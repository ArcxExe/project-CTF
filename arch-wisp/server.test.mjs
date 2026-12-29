import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

import { createArchWispServer } from "./server.mjs";

async function startServer(config = {}) {
  const server = createArchWispServer({ port: 0, host: "127.0.0.1", ...config });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { server, port: address.port };
}

function stopServer(server, sockets = []) {
  for (const socket of sockets) {
    socket.destroy();
  }
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(resolve));
}

function openUpgrade(port, path) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const req = http.request({
      host: "127.0.0.1",
      port,
      path,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": key,
      },
    });

    req.on("upgrade", (res, socket) => {
      resolve({ kind: "upgrade", statusCode: res.statusCode, socket });
    });

    req.on("response", (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          kind: "response",
          statusCode: res.statusCode,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });

    req.on("error", reject);
    req.end();
  });
}

test("GET /healthz returns 200 text/plain ok", async (t) => {
  const { server, port } = await startServer();
  t.after(() => stopServer(server));

  const res = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /^text\/plain/);
  assert.equal(await res.text(), "ok");
});

test("WS upgrade on unknown path closes the socket", async (t) => {
  const { server, port } = await startServer();
  t.after(() => stopServer(server));

  const result = await openUpgrade(port, "/not-wisp").catch((err) => ({
    kind: "error",
    code: err.code,
  }));

  if (result.kind === "upgrade") {
    result.socket.destroy();
    assert.fail("expected unknown path upgrade to be rejected");
  }
  assert.ok(result.kind === "error" || (result.kind === "response" && result.statusCode === 404));

  const proxyBypass = await openUpgrade(port, "/wisp/127.0.0.1:80").catch((err) => ({
    kind: "error",
    code: err.code,
  }));
  if (proxyBypass.kind === "upgrade") {
    proxyBypass.socket.destroy();
    assert.fail("expected wsproxy-style path /wisp/host:port to be rejected");
  }
  assert.ok(proxyBypass.kind === "error" || (proxyBypass.kind === "response" && proxyBypass.statusCode === 404));

  const queryProxyBypass = await openUpgrade(port, "/wisp/?/1.1.1.1:80").catch((err) => ({
    kind: "error",
    code: err.code,
  }));
  if (queryProxyBypass.kind === "upgrade") {
    queryProxyBypass.socket.destroy();
    assert.fail("expected query-string wsproxy bypass /wisp/?/1.1.1.1:80 to be rejected");
  }
  assert.ok(
    queryProxyBypass.kind === "error" ||
      (queryProxyBypass.kind === "response" && queryProxyBypass.statusCode === 404),
  );
});

test("maxConnections limits concurrent WebSocket connections and returns 503", async (t) => {
  const sockets = [];
  const { server, port } = await startServer({ maxConnections: 2 });
  t.after(() => stopServer(server, sockets));

  const conn1 = await openUpgrade(port, "/wisp/");
  assert.equal(conn1.kind, "upgrade");
  assert.equal(conn1.statusCode, 101);
  sockets.push(conn1.socket);

  const conn2 = await openUpgrade(port, "/wisp/");
  assert.equal(conn2.kind, "upgrade");
  assert.equal(conn2.statusCode, 101);
  sockets.push(conn2.socket);

  const conn3 = await openUpgrade(port, "/wisp/");
  assert.equal(conn3.kind, "response");
  assert.equal(conn3.statusCode, 503);

  const closed = new Promise((resolve) => conn1.socket.once("close", resolve));
  conn1.socket.destroy();
  await closed;

  // Give the server event loop a tick to observe the closed socket.
  await new Promise((resolve) => setTimeout(resolve, 25));

  const conn4 = await openUpgrade(port, "/wisp/");
  assert.equal(conn4.kind, "upgrade");
  assert.equal(conn4.statusCode, 101);
  sockets.push(conn4.socket);
});

test("createArchWispServer configures wisp options for SSRF protection and limits", () => {
  createArchWispServer({
    maxStreamsPerConn: 16,
    blockedPorts: new Set([25, 465]),
  });

  assert.equal(wisp.options.allow_private_ips, false);
  assert.equal(wisp.options.allow_loopback_ips, false);
  assert.equal(wisp.options.allow_direct_ip, true);
  assert.equal(wisp.options.stream_limit_total, 16);
  assert.deepEqual(wisp.options.port_blacklist, [25, 465]);
  assert.equal(typeof wisp.options.dns_method, "function");

  const isBlacklisted = (host) => wisp.options.hostname_blacklist.some((entry) => entry.test(host));
  for (const blocked of ["localhost", "postgres", "db.internal", "127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
    assert.equal(isBlacklisted(blocked), true, `expected ${blocked} to be blacklisted`);
  }
  for (const allowed of ["mirror.archlinux32.org", "1.1.1.1", "2606:2800:220:1:248:1893:25c8:1946"]) {
    assert.equal(isBlacklisted(allowed), false, `expected ${allowed} to be allowed`);
  }
});

function buildDnsQuery(name, txId = 0x1234) {
  const labels = name.split(".").flatMap((part) => {
    const buf = Buffer.from(part, "ascii");
    return [buf.length, ...buf];
  });
  return Buffer.from([
    (txId >> 8) & 0xff, txId & 0xff,
    0x01, 0x00, // standard query, RD=1
    0x00, 0x01, // QDCOUNT=1
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ...labels, 0x00,
    0x00, 0x01, // QTYPE=A
    0x00, 0x01, // QCLASS=IN
  ]);
}

test("POST /dns-query forwards public DNS queries and refuses internal hostnames", async (t) => {
  const forwarded = [];
  const { server, port } = await startServer({
    dnsForwarder: async (query) => {
      forwarded.push(query);
      const reply = Buffer.from(query);
      reply.writeUInt16BE(0x8180, 2); // QR=1, RD=1, RA=1, NOERROR
      return reply;
    },
  });
  t.after(() => stopServer(server));

  const publicQuery = buildDnsQuery("example.com", 0xabcd);
  const okRes = await fetch(`http://127.0.0.1:${port}/dns-query`, {
    method: "POST",
    headers: { "Content-Type": "application/dns-message" },
    body: publicQuery,
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("content-type"), "application/dns-message");
  const okBuf = Buffer.from(await okRes.arrayBuffer());
  assert.equal(okBuf.readUInt16BE(0), 0xabcd);
  assert.equal(okBuf.readUInt16BE(2) & 0x000f, 0); // NOERROR
  assert.equal(forwarded.length, 1);

  for (const blockedName of ["backend", "postgres", "db.internal", "service.local", "localhost"]) {
    const blockedQuery = buildDnsQuery(blockedName, 0x4321);
    const blockedRes = await fetch(`http://127.0.0.1:${port}/dns-query`, {
      method: "POST",
      headers: { "Content-Type": "application/dns-message" },
      body: blockedQuery,
    });
    assert.equal(blockedRes.status, 200);
    assert.equal(blockedRes.headers.get("content-type"), "application/dns-message");
    const refusedBuf = Buffer.from(await blockedRes.arrayBuffer());
    assert.equal(refusedBuf.readUInt16BE(0), 0x4321);
    assert.equal(refusedBuf.readUInt16BE(2) & 0x800f, 0x8005, `expected REFUSED for ${blockedName}`);
  }
  assert.equal(forwarded.length, 1, "blocked hostnames must never hit upstream DNS");

  const wrongTypeRes = await fetch(`http://127.0.0.1:${port}/dns-query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(wrongTypeRes.status, 415);

  const malformedRes = await fetch(`http://127.0.0.1:${port}/dns-query`, {
    method: "POST",
    headers: { "Content-Type": "application/dns-message" },
    body: Buffer.from([1, 2, 3]),
  });
  assert.equal(malformedRes.status, 400);
});
