import dns from "node:dns";
import ipaddr from "ipaddr.js";

const DEFAULT_BLOCKED_PORTS = [25];

const BLOCKED_IPV4_CIDRS = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
].map((cidr) => ipaddr.parseCIDR(cidr));

const BLOCKED_IPV6_CIDRS = [
  "::/128", // also subsumed by ::/96 below
  "::1/128", // also subsumed by ::/96 below
  "::/96", // deprecated IPv4-compatible IPv6
  "::ffff:0:0:0/96", // IPv4-translated IPv6 (RFC 2765)
  "64:ff9b::/96", // NAT64 well-known prefix (RFC 6052)
  "64:ff9b:1::/48", // NAT64 local-use prefix (RFC 8215)
  "100::/64", // discard-only prefix (RFC 6666)
  "fc00::/7",
  "fe80::/10",
  "ff00::/8",
  "2001::/32",
  "2002::/16",
].map((cidr) => ipaddr.parseCIDR(cidr));

const BLOCKED_HOSTNAME_SUFFIXES = [".local", ".internal", ".localhost"];

/**
 * Parse a comma-separated list of blocked TCP/UDP ports.
 * Defaults to port 25 (SMTP) when unset, empty, or containing no valid ports.
 * @param {string} [raw]
 * @returns {Set<number>}
 */
export function parseBlockedPorts(raw) {
  if (raw == null || String(raw).trim() === "") {
    return new Set(DEFAULT_BLOCKED_PORTS);
  }

  const ports = new Set();
  for (const token of String(raw).split(",")) {
    const trimmed = token.trim();
    if (!/^\d+$/.test(trimmed)) {
      continue;
    }
    const port = Number.parseInt(trimmed, 10);
    if (port >= 1 && port <= 65535) {
      ports.add(port);
    }
  }
  return ports.size > 0 ? ports : new Set(DEFAULT_BLOCKED_PORTS);
}

/**
 * Check whether a hostname should be blocked for SSRF protection.
 * Blocks empty strings, single-label names, and internal suffixes.
 * @param {string} hostname
 * @returns {boolean}
 */
export function isBlockedHostname(hostname) {
  if (typeof hostname !== "string") {
    return true;
  }

  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!normalized) {
    return true;
  }

  if (BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => normalized.endsWith(suffix))) {
    return true;
  }

  if (!normalized.includes(".")) {
    return true;
  }

  if (normalized.split(".").some((label) => label.length === 0)) {
    return true;
  }

  return false;
}

/**
 * Check whether an IP string is invalid or falls into a blocked CIDR range.
 * IPv4-mapped IPv6 addresses (::ffff:*) are unwrapped and checked as IPv4.
 * Fails closed (returns true) for invalid or zone-scoped IP strings.
 * @param {string} ip
 * @returns {boolean}
 */
export function isBlockedIp(ip) {
  if (typeof ip !== "string") {
    return true;
  }

  const trimmed = ip.trim();
  if (!trimmed || trimmed.includes("%") || !ipaddr.isValid(trimmed)) {
    return true;
  }

  let addr = ipaddr.parse(trimmed);
  if (addr.kind() === "ipv6" && addr.isIPv4MappedAddress()) {
    addr = addr.toIPv4Address();
  }

  const blockedCidrs = addr.kind() === "ipv4" ? BLOCKED_IPV4_CIDRS : BLOCKED_IPV6_CIDRS;
  return blockedCidrs.some((cidr) => addr.match(cidr));
}

function canonicalizePublicIp(ip) {
  let addr = ipaddr.parse(ip.trim());
  if (addr.kind() === "ipv6" && addr.isIPv4MappedAddress()) {
    addr = addr.toIPv4Address();
  }
  return addr.toString();
}

/**
 * Create a DNS lookup function compatible with wisp-js `options.dns_method`
 * that validates hostnames and every resolved IP address before returning.
 * @param {typeof dns.promises.lookup} [lookupFn]
 * @param {{ blockedPorts?: Set<number> }} [options]
 * @returns {(hostname: string) => Promise<string>}
 */
export function createSafeDnsLookup(lookupFn = dns.promises.lookup, options = {}) {
  void options;
  if (typeof lookupFn !== "function") {
    throw new TypeError("lookupFn must be a function");
  }

  return async (hostname) => {
    if (typeof hostname !== "string") {
      throw new Error("Blocked hostname: expected a string");
    }

    const trimmed = hostname.trim();
    if (ipaddr.isValid(trimmed)) {
      if (isBlockedIp(trimmed)) {
        throw new Error(`Blocked IP address: ${trimmed}`);
      }
      return canonicalizePublicIp(trimmed);
    }

    if (isBlockedHostname(trimmed)) {
      throw new Error(`Blocked hostname: ${trimmed}`);
    }

    const result = await lookupFn(trimmed, { all: true, verbatim: true });
    const entries = Array.isArray(result) ? result : [result];
    if (entries.length === 0) {
      throw new Error(`DNS lookup returned no addresses for ${trimmed}`);
    }

    const verified = [];
    for (const entry of entries) {
      const address = typeof entry === "string" ? entry : entry?.address;
      if (typeof address !== "string" || isBlockedIp(address)) {
        throw new Error(`Blocked resolved IP address for ${trimmed}: ${String(address)}`);
      }
      verified.push(canonicalizePublicIp(address));
    }

    return verified[0];
  };
}
