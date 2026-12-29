import test from "node:test";
import assert from "node:assert/strict";

import {
  parseBlockedPorts,
  isBlockedHostname,
  isBlockedIp,
  createSafeDnsLookup,
} from "./ssrf-guard.mjs";

test("isBlockedIp blocks private, loopback, link-local, special, multicast, and IPv4-mapped addresses", () => {
  const blocked = [
    "0.0.0.0",
    "10.0.0.1",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.17.0.2",
    "192.0.0.1",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "240.0.0.1",
    "::",
    "::1",
    "fc00::1",
    "fe80::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::7f00:1",
    "::ffff:0:127.0.0.1",
    "64:ff9b::127.0.0.1",
    "64:ff9b:1::127.0.0.1",
    "100::1",
    "127.1",
    "2130706433",
    "0x7f000001",
    "fe80::1%eth0",
    "",
    "not-an-ip",
  ];

  for (const ip of blocked) {
    assert.equal(isBlockedIp(ip), true, `expected ${JSON.stringify(ip)} to be blocked`);
  }
});

test("isBlockedIp allows public IPv4 and IPv6 addresses", () => {
  const allowed = [
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "2606:2800:220:1:248:1893:25c8:1946",
  ];

  for (const ip of allowed) {
    assert.equal(isBlockedIp(ip), false, `expected ${ip} to be allowed`);
  }
});

test("isBlockedHostname blocks single-label, internal suffixes, and empty hostnames", () => {
  const blocked = [
    "localhost",
    "localhost.",
    "LOCALHOST.",
    "postgres",
    "backend",
    "frontend",
    "telegram",
    "arch-wisp",
    "db.internal",
    "DB.INTERNAL.",
    "printer.local",
    "foo.localhost",
    "",
    "   ",
  ];

  for (const host of blocked) {
    assert.equal(isBlockedHostname(host), true, `expected ${JSON.stringify(host)} to be blocked`);
  }
});

test("isBlockedHostname allows public multi-label hostnames", () => {
  const allowed = [
    "mirror.archlinux32.org",
    "archlinux32.org",
    "example.com",
    "example.com.",
  ];

  for (const host of allowed) {
    assert.equal(isBlockedHostname(host), false, `expected ${host} to be allowed`);
  }
});

test("createSafeDnsLookup rejects DNS rebinding to private IP and dual-record private IPs", async () => {
  const singlePrivateLookup = createSafeDnsLookup(async () => ({
    address: "127.0.0.1",
    family: 4,
  }));
  await assert.rejects(() => singlePrivateLookup("rebind.example.com"), /blocked/i);

  const dualRecordLookup = createSafeDnsLookup(async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "10.0.0.5", family: 4 },
  ]);
  await assert.rejects(() => dualRecordLookup("dual.example.com"), /blocked/i);

  const mappedIpv6Lookup = createSafeDnsLookup(async () => [
    { address: "::ffff:169.254.169.254", family: 6 },
  ]);
  await assert.rejects(() => mappedIpv6Lookup("meta.example.com"), /blocked/i);

  let called = false;
  const blockedHostLookup = createSafeDnsLookup(async () => {
    called = true;
    return [{ address: "1.1.1.1", family: 4 }];
  });
  await assert.rejects(() => blockedHostLookup("db.internal"), /blocked/i);
  assert.equal(called, false, "DNS lookup must not run for blocked hostnames");

  const emptyLookup = createSafeDnsLookup(async () => []);
  await assert.rejects(() => emptyLookup("empty.example.com"));
});

test("createSafeDnsLookup returns verified public IP and passes all/verbatim options", async () => {
  let receivedHost = null;
  let receivedOpts = null;
  const safeLookup = createSafeDnsLookup(async (hostname, opts) => {
    receivedHost = hostname;
    receivedOpts = opts;
    return [{ address: "93.184.216.34", family: 4 }];
  });

  const ip = await safeLookup("example.com");
  assert.equal(ip, "93.184.216.34");
  assert.equal(receivedHost, "example.com");
  assert.deepEqual(receivedOpts, { all: true, verbatim: true });

  const mappedPublicLookup = createSafeDnsLookup(async () => [
    { address: "::ffff:1.1.1.1", family: 6 },
  ]);
  assert.equal(await mappedPublicLookup("cloudflare.example"), "1.1.1.1");
});

test("parseBlockedPorts defaults to {25} and parses comma-separated ports", () => {
  assert.deepEqual(parseBlockedPorts(), new Set([25]));
  assert.deepEqual(parseBlockedPorts(""), new Set([25]));
  assert.deepEqual(parseBlockedPorts("smtp"), new Set([25]));
  assert.deepEqual(parseBlockedPorts("25;465"), new Set([25]));
  assert.deepEqual(parseBlockedPorts("70000"), new Set([25]));
  assert.deepEqual(parseBlockedPorts("25, 465, 587"), new Set([25, 465, 587]));
  assert.deepEqual(parseBlockedPorts("25, invalid, 70000, 0, 587"), new Set([25, 587]));
});
