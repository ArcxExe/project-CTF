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

  configureWispOptions({ maxStreamsPerConn, blockedPorts });

  let activeConnections = 0;

  const server = http.createServer((req, res) => {
    const pathname = parsePathname(req.url);
    if (req.method === "GET" && pathname === "/healthz") {
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": "2",
      });
      res.end("ok");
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

  const server = createArchWispServer({
    port,
    host,
    maxConnections,
    maxStreamsPerConn,
    blockedPorts,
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
