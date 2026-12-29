import dgram from "node:dgram";
import http from "node:http";
import { pathToFileURL } from "node:url";
import ipaddr from "ipaddr.js";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import {
  parseBlockedPorts,
  isBlockedHostname,
  isBlockedIp,
  createSafeDnsLookup,
} from "./ssrf-guard.mjs";

const DEFAULT_PORT = 8085;
const DEFAULT_HOST = "0.0.0.0";
const DEFAULT_MAX_CONNECTIONS = 64;
const DEFAULT_MAX_STREAMS_PER_CONN = 32;
const WISP_PATH = "/wisp/";
const DNS_QUERY_PATH = "/dns-query";
const MAX_DNS_QUERY_BYTES = 4096;
const DEFAULT_DNS_SERVERS = ["1.1.1.1", "8.8.8.8"];
const DEFAULT_DNS_TIMEOUT_MS = 2500;

function parsePositiveInt(raw, fallback) {
  if (raw == null || String(raw).trim() === "") {
    return fallback;
  }
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return parsed > 0 ? parsed : fallback;
}

function parsePathname(rawUrl) {
  try {
    return new URL(rawUrl ?? "/", "http://localhost").pathname;
  } catch {
    return null;
  }
}

function parseDnsServerTarget(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith("[")) {
    const closeIdx = trimmed.indexOf("]");
    if (closeIdx < 0) {
      return null;
    }
    const host = trimmed.slice(1, closeIdx);
    if (!ipaddr.isValid(host) || ipaddr.parse(host).kind() !== "ipv6") {
      return null;
    }
    const rest = trimmed.slice(closeIdx + 1);
    if (!rest) {
      return { host, port: 53, family: 6 };
    }
    if (!rest.startsWith(":")) {
      return null;
    }
    const port = parsePositiveInt(rest.slice(1), 0);
    return port >= 1 && port <= 65535 ? { host, port, family: 6 } : null;
  }

  if (ipaddr.isValid(trimmed)) {
    const family = ipaddr.parse(trimmed).kind() === "ipv6" ? 6 : 4;
    return { host: trimmed, port: 53, family };
  }

  const lastColon = trimmed.lastIndexOf(":");
  if (lastColon > 0) {
    const host = trimmed.slice(0, lastColon);
    const port = parsePositiveInt(trimmed.slice(lastColon + 1), 0);
    if (ipaddr.isValid(host) && ipaddr.parse(host).kind() === "ipv4" && port >= 1 && port <= 65535) {
      return { host, port, family: 4 };
    }
  }
  return null;
}

function parseDnsServers(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string" && raw.trim().length > 0
      ? raw.split(",")
      : [];
  const parsed = list.map(parseDnsServerTarget).filter(Boolean);
  return parsed.length > 0
    ? parsed
    : DEFAULT_DNS_SERVERS.map(parseDnsServerTarget).filter(Boolean);
}

/**
 * Parse question domain names from a DNS wire-format query packet.
 * Returns null if the packet is malformed or not a DNS query.
 * @param {Buffer} packet
 * @returns {{ names: string[], questionEndOffset: number } | null}
 */
export function parseDnsQueryPacket(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 12) {
    return null;
  }
  const flags = packet.readUInt16BE(2);
  if ((flags & 0x8000) !== 0) {
    return null;
  }
  const qdcount = packet.readUInt16BE(4);
  if (qdcount < 1 || qdcount > 16) {
    return null;
  }

  let offset = 12;
  const names = [];
  for (let i = 0; i < qdcount; i += 1) {
    const labels = [];
    let guard = 0;
    while (offset < packet.length) {
      const len = packet[offset];
      if (len === 0) {
        offset += 1;
        break;
      }
      // Reject compression pointers and reserved label types in client queries.
      if ((len & 0xc0) !== 0 || len > 63) {
        return null;
      }
      offset += 1;
      if (offset + len > packet.length) {
        return null;
      }
      labels.push(packet.subarray(offset, offset + len).toString("ascii"));
      offset += len;
      guard += 1;
      if (guard > 127) {
        return null;
      }
    }
    if (offset + 4 > packet.length) {
      return null;
    }
    offset += 4; // QTYPE (2) + QCLASS (2)
    names.push(labels.join("."));
  }

  return { names, questionEndOffset: offset };
}

/**
 * Build a DNS REFUSED (RCODE=5) wire reply for a blocked query.
 * @param {Buffer} query
 * @param {number} questionEndOffset
 * @returns {Buffer}
 */
export function buildDnsRefusedReply(query, questionEndOffset) {
  const reply = Buffer.from(query.subarray(0, questionEndOffset));
  const reqFlags = query.readUInt16BE(2);
  // QR=1, preserve OPCODE + RD, RA=1, RCODE=5 (REFUSED)
  const respFlags = 0x8000 | (reqFlags & 0x7900) | 0x0080 | 0x0005;
  reply.writeUInt16BE(respFlags, 2);
  reply.writeUInt16BE(0, 6); // ANCOUNT
  reply.writeUInt16BE(0, 8); // NSCOUNT
  reply.writeUInt16BE(0, 10); // ARCOUNT
  return reply;
}

function forwardDnsQueryOverUdp(query, targets, timeoutMs = DEFAULT_DNS_TIMEOUT_MS) {
  const queryId = query.readUInt16BE(0);
  const tryTarget = (target) =>
    new Promise((resolve, reject) => {
      const socket = dgram.createSocket(target.family === 6 ? "udp6" : "udp4");
      let settled = false;
      const finish = (err, msg) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          // Ignore already-closed socket.
        }
        if (err) {
          reject(err);
        } else {
          resolve(msg);
        }
      };

      const timer = setTimeout(() => {
        finish(new Error(`DNS upstream timeout (${target.host}:${target.port})`));
      }, timeoutMs);

      socket.on("error", (err) => finish(err));
      socket.on("message", (msg) => {
        if (msg.length >= 12 && msg.readUInt16BE(0) === queryId) {
          finish(null, msg);
        }
      });

      socket.send(query, target.port, target.host, (err) => {
        if (err) {
          finish(err);
        }
      });
    });

  return (async () => {
    let lastError = new Error("No DNS upstream servers configured");
    for (const target of targets) {
      try {
        return await tryTarget(target);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  })();
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let rejected = false;

    req.on("data", (chunk) => {
      if (rejected) {
        return;
      }
      total += chunk.length;
      if (total > maxBytes) {
        rejected = true;
        const err = new Error("Payload Too Large");
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!rejected) {
        resolve(Buffer.concat(chunks, total));
      }
    });
    req.on("error", (err) => {
      if (!rejected) {
        rejected = true;
        reject(err);
      }
    });
  });
}

const hostnameBlacklistEntry = {
  test(raw) {
    if (typeof raw !== "string") {
      return true;
    }
    const candidate = raw.trim();
    if (ipaddr.isValid(candidate)) {
      return isBlockedIp(candidate);
    }
    return isBlockedHostname(candidate);
  },
};

function configureWispOptions({ maxStreamsPerConn, blockedPorts }) {
  wisp.options.allow_private_ips = false;
  wisp.options.allow_loopback_ips = false;
  wisp.options.allow_direct_ip = true;
  wisp.options.allow_tcp_streams = true;
  wisp.options.allow_udp_streams = true;
  wisp.options.dns_method = createSafeDnsLookup(undefined, { blockedPorts });
  wisp.options.port_blacklist = [...blockedPorts];
  wisp.options.hostname_blacklist = [hostnameBlacklistEntry];
  // NOTE: wisp-js v0.5.5 inserts the pending stream before calling
  // is_stream_allowed (>=), so this caps concurrent streams at maxStreamsPerConn - 1.
  wisp.options.stream_limit_total = maxStreamsPerConn;
}

/**
 * Create the SSRF-guarded arch-wisp HTTP/WebSocket server.
 * Does not bind or listen; callers invoke server.listen().
 * @param {{
 *   port?: number;
 *   host?: string;
 *   maxConnections?: number;
 *   maxStreamsPerConn?: number;
 *   blockedPorts?: Set<number>;
 * }} [config]
 * @returns {http.Server}
 */
export function createArchWispServer(config = {}) {
  const maxConnections = parsePositiveInt(config.maxConnections, DEFAULT_MAX_CONNECTIONS);
  const maxStreamsPerConn = parsePositiveInt(config.maxStreamsPerConn, DEFAULT_MAX_STREAMS_PER_CONN);
  const blockedPorts = config.blockedPorts instanceof Set
    ? new Set(config.blockedPorts)
    : parseBlockedPorts();
  const dnsServers = parseDnsServers(config.dnsServers);
  const dnsTimeoutMs = parsePositiveInt(config.dnsTimeoutMs, DEFAULT_DNS_TIMEOUT_MS);
  const dnsForwarder =
    typeof config.dnsForwarder === "function"
      ? config.dnsForwarder
      : (query) => forwardDnsQueryOverUdp(query, dnsServers, dnsTimeoutMs);

  configureWispOptions({ maxStreamsPerConn, blockedPorts });

  let activeConnections = 0;

  const server = http.createServer(async (req, res) => {
    const pathname = parsePathname(req.url);
    if (req.method === "GET" && pathname === "/healthz") {
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": "2",
      });
      res.end("ok");
      return;
    }

    if (req.method === "POST" && pathname === DNS_QUERY_PATH) {
      const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
      if (!contentType.startsWith("application/dns-message")) {
        res.writeHead(415, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": "22",
        });
        res.end("unsupported media type");
        return;
      }

      let body;
      try {
        body = await readRequestBody(req, MAX_DNS_QUERY_BYTES);
      } catch (err) {
        const status = err?.statusCode === 413 ? 413 : 400;
        const msg = status === 413 ? "payload too large" : "bad request";
        res.writeHead(status, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": String(msg.length),
        });
        res.end(msg);
        return;
      }

      const parsed = parseDnsQueryPacket(body);
      if (!parsed) {
        res.writeHead(400, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": "17",
        });
        res.end("invalid dns query");
        return;
      }

      if (parsed.names.some((name) => isBlockedHostname(name))) {
        const refused = buildDnsRefusedReply(body, parsed.questionEndOffset);
        res.writeHead(200, {
          "Content-Type": "application/dns-message",
          "Cache-Control": "no-store",
          "Content-Length": String(refused.length),
        });
        res.end(refused);
        return;
      }

      try {
        const reply = await dnsForwarder(body);
        res.writeHead(200, {
          "Content-Type": "application/dns-message",
          "Cache-Control": "no-store",
          "Content-Length": String(reply.length),
        });
        res.end(reply);
      } catch {
        res.writeHead(502, {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Length": "11",
        });
        res.end("bad gateway");
      }
      return;
    }

    res.writeHead(404, {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Length": "9",
    });
    res.end("not found");
  });

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});

    // Require exact raw URL match so query strings like /wisp/?/host:port cannot
    // bypass wisp-js's endsWith("/") check and enter WSProxyConnection.
    if (req.url !== WISP_PATH) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }

    if (activeConnections >= maxConnections) {
      socket.end(
        "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: 19\r\n\r\nService Unavailable",
      );
      return;
    }

    activeConnections += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        activeConnections -= 1;
      }
    };
    socket.once("close", release);

    try {
      wisp.routeRequest(req, socket, head);
    } catch {
      release();
      socket.destroy();
    }
  });

  return server;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = parsePositiveInt(process.env.PORT, DEFAULT_PORT);
  const host = process.env.HOST?.trim() || DEFAULT_HOST;
  const maxConnections = parsePositiveInt(process.env.WISP_MAX_CONNECTIONS, DEFAULT_MAX_CONNECTIONS);
  const maxStreamsPerConn = parsePositiveInt(
    process.env.WISP_MAX_STREAMS_PER_CONN,
    DEFAULT_MAX_STREAMS_PER_CONN,
  );
  const blockedPorts = parseBlockedPorts(process.env.WISP_BLOCKED_PORTS);
  const dnsServers = process.env.WISP_DNS_SERVERS;

  const server = createArchWispServer({
    port,
    host,
    maxConnections,
    maxStreamsPerConn,
    blockedPorts,
    dnsServers,
  });

  server.listen(port, host, () => {
    console.log(
      `arch-wisp listening on ${host}:${port} (maxConnections=${maxConnections}, maxStreamsPerConn=${maxStreamsPerConn}, blockedPorts=${[...blockedPorts].join(",")})`,
    );
  });

  const shutdown = () => {
    server.closeAllConnections?.();
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
