import type { V86 } from "v86";
import type { ArchVmManifest } from "../model/archVmTypes";

const ARCH_VM_RUNTIME_BASE = "/arch-vm-runtime";
const V86_WASM_PATH = `${ARCH_VM_RUNTIME_BASE}/v86.wasm`;
const DEFAULT_BIOS_URL = "/arch-vm/seabios.bin";
const DEFAULT_VGA_BIOS_URL = "/arch-vm/vgabios.bin";
export const ARCH_DNS_QUERY_URL = "/arch-wisp/dns-query";

const ETH_HEADER_BYTES = 14;
const IPV4_MIN_HEADER_BYTES = 20;
const UDP_HEADER_BYTES = 8;
const DNS_MIN_HEADER_BYTES = 12;
const ETH_TYPE_IPV4 = 0x0800;
const IP_PROTO_UDP = 17;
const DNS_PORT = 53;

export interface ParsedDnsQueryFrame {
  srcMac: Uint8Array;
  dstMac: Uint8Array;
  srcIp: Uint8Array;
  dstIp: Uint8Array;
  srcPort: number;
  dnsPayload: Uint8Array;
}

export interface ArchVmController {
  saveState(): Promise<ArrayBuffer>;
  restoreState(raw: ArrayBuffer): Promise<void>;
  sendSerialInput(data: string): void;
  reconnectNetwork(): void;
  stop(): Promise<void>;
  run(): Promise<void>;
  destroy(): Promise<void>;
}

export interface CreateV86ArchControllerOptions {
  manifest: ArchVmManifest;
  relayUrl: string;
  dnsQueryUrl?: string;
  onSerialByte: (byte: number) => void;
  onEmulatorReady?: () => void;
  onNetworkStatus?: (status: "connected" | "disconnected") => void;
  onError?: (err: Error) => void;
  initialState?: ArrayBuffer;
}

/**
 * Unmangled internal fields exposed on v86's Wisp network adapter (`wisp://` / `wisps://`
 * backend in v86@0.5.553). v86 does not emit bus events for Wisp socket lifecycle or
 * provide a public reconnect method, so we hook these defensively if present.
 */
interface V86WispAdapter {
  wispws?: WebSocket | null;
  register_ws?: (url: string) => void;
  send?: (data: Uint8Array) => void;
  receive?: (data: Uint8Array) => void;
}

type V86WithNetworkAdapter = V86 & {
  network_adapter?: V86WispAdapter;
};

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

export function withImageVersion(url: string, imageVersion: string): string {
  const trimmedVersion = imageVersion.trim();
  if (!trimmedVersion) {
    return url;
  }
  const hashIndex = url.indexOf("#");
  const baseAndQuery = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  const queryIndex = baseAndQuery.indexOf("?");
  if (queryIndex >= 0) {
    const query = baseAndQuery.slice(queryIndex + 1);
    const params = new URLSearchParams(query);
    if (params.has("v")) {
      return url;
    }
    const separator = query.length > 0 ? "&" : "";
    return `${baseAndQuery}${separator}v=${encodeURIComponent(trimmedVersion)}${hash}`;
  }
  return `${baseAndQuery}?v=${encodeURIComponent(trimmedVersion)}${hash}`;
}

export function extractDnsQueryFrame(
  frame: Uint8Array,
): ParsedDnsQueryFrame | null {
  if (
    frame.byteLength <
    ETH_HEADER_BYTES + IPV4_MIN_HEADER_BYTES + UDP_HEADER_BYTES + DNS_MIN_HEADER_BYTES
  ) {
    return null;
  }

  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  if (view.getUint16(12, false) !== ETH_TYPE_IPV4) {
    return null;
  }

  const versionAndIhl = frame[ETH_HEADER_BYTES];
  if ((versionAndIhl >> 4) !== 4) {
    return null;
  }
  const ihl = (versionAndIhl & 0x0f) * 4;
  if (ihl < IPV4_MIN_HEADER_BYTES) {
    return null;
  }

  const ipTotalLen = view.getUint16(ETH_HEADER_BYTES + 2, false);
  if (
    ipTotalLen < ihl + UDP_HEADER_BYTES + DNS_MIN_HEADER_BYTES ||
    ETH_HEADER_BYTES + ipTotalLen > frame.byteLength
  ) {
    return null;
  }

  if (frame[ETH_HEADER_BYTES + 9] !== IP_PROTO_UDP) {
    return null;
  }

  const udpOffset = ETH_HEADER_BYTES + ihl;
  const srcPort = view.getUint16(udpOffset, false);
  const dstPort = view.getUint16(udpOffset + 2, false);
  if (dstPort !== DNS_PORT) {
    return null;
  }

  const udpLen = view.getUint16(udpOffset + 4, false);
  if (
    udpLen < UDP_HEADER_BYTES + DNS_MIN_HEADER_BYTES ||
    ihl + udpLen > ipTotalLen
  ) {
    return null;
  }

  const dnsStart = udpOffset + UDP_HEADER_BYTES;
  const dnsLen = udpLen - UDP_HEADER_BYTES;

  return {
    dstMac: frame.slice(0, 6),
    srcMac: frame.slice(6, 12),
    srcIp: frame.slice(ETH_HEADER_BYTES + 12, ETH_HEADER_BYTES + 16),
    dstIp: frame.slice(ETH_HEADER_BYTES + 16, ETH_HEADER_BYTES + 20),
    srcPort,
    dnsPayload: frame.slice(dnsStart, dnsStart + dnsLen),
  };
}

function computeIpv4HeaderChecksum(frame: Uint8Array, ipOffset: number): number {
  let sum = 0;
  for (let i = 0; i < IPV4_MIN_HEADER_BYTES; i += 2) {
    sum += (frame[ipOffset + i] << 8) | frame[ipOffset + i + 1];
  }
  while (sum > 0xffff) {
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  return (~sum) & 0xffff;
}

export function buildDnsReplyFrame(
  query: ParsedDnsQueryFrame,
  dnsResponse: Uint8Array,
): Uint8Array {
  const udpLen = UDP_HEADER_BYTES + dnsResponse.byteLength;
  const ipTotalLen = IPV4_MIN_HEADER_BYTES + udpLen;
  const frame = new Uint8Array(ETH_HEADER_BYTES + ipTotalLen);
  const view = new DataView(frame.buffer);

  // Ethernet header
  frame.set(query.srcMac, 0);
  frame.set(query.dstMac, 6);
  view.setUint16(12, ETH_TYPE_IPV4, false);

  // IPv4 header
  frame[ETH_HEADER_BYTES] = 0x45;
  frame[ETH_HEADER_BYTES + 1] = 0x00;
  view.setUint16(ETH_HEADER_BYTES + 2, ipTotalLen, false);
  view.setUint16(ETH_HEADER_BYTES + 4, 0, false);
  view.setUint16(ETH_HEADER_BYTES + 6, 0x4000, false);
  frame[ETH_HEADER_BYTES + 8] = 64;
  frame[ETH_HEADER_BYTES + 9] = IP_PROTO_UDP;
  view.setUint16(ETH_HEADER_BYTES + 10, 0, false);
  frame.set(query.dstIp, ETH_HEADER_BYTES + 12);
  frame.set(query.srcIp, ETH_HEADER_BYTES + 16);
  view.setUint16(
    ETH_HEADER_BYTES + 10,
    computeIpv4HeaderChecksum(frame, ETH_HEADER_BYTES),
    false,
  );

  // UDP header (checksum 0 is valid for IPv4 per RFC 768)
  const udpOffset = ETH_HEADER_BYTES + IPV4_MIN_HEADER_BYTES;
  view.setUint16(udpOffset, DNS_PORT, false);
  view.setUint16(udpOffset + 2, query.srcPort, false);
  view.setUint16(udpOffset + 4, udpLen, false);
  view.setUint16(udpOffset + 6, 0, false);

  frame.set(dnsResponse, udpOffset + UDP_HEADER_BYTES);
  return frame;
}

export async function createV86ArchController(
  options: CreateV86ArchControllerOptions,
): Promise<ArchVmController> {
  const {
    manifest,
    relayUrl,
    dnsQueryUrl = ARCH_DNS_QUERY_URL,
    onSerialByte,
    onEmulatorReady,
    onNetworkStatus,
    onError,
    initialState,
  } = options;

  const { V86: V86Constructor } = await import("v86");
  const versionedUrl = (url: string): string =>
    withImageVersion(url, manifest.imageVersion);

  const emulator = new V86Constructor({
    memory_size: manifest.memorySizeMb * 1024 * 1024,
    hda: {
      url: versionedUrl(manifest.diskUrl),
      async: true,
      size: manifest.diskSizeBytes,
    },
    bzimage: {
      url: versionedUrl(manifest.kernelUrl),
    },
    initrd: {
      url: versionedUrl(manifest.initrdUrl),
    },
    cmdline: manifest.cmdline,
    net_device: {
      type: "virtio",
      relay_url: relayUrl,
    },
    wasm_path: V86_WASM_PATH,
    bios: {
      url: versionedUrl(manifest.biosUrl ?? DEFAULT_BIOS_URL),
    },
    vga_bios: {
      url: versionedUrl(manifest.vgaBiosUrl ?? DEFAULT_VGA_BIOS_URL),
    },
    autostart: !initialState,
  }) as V86WithNetworkAdapter;

  let destroyed = false;
  let detachSocketListeners: (() => void) | null = null;
  let hookedAdapter: V86WispAdapter | null = null;
  let originalRegisterWs: ((url: string) => void) | null = null;

  const attachSocketListeners = (socket: WebSocket | null | undefined): void => {
    detachSocketListeners?.();
    detachSocketListeners = null;

    if (!socket || typeof socket.addEventListener !== "function") {
      return;
    }

    const handleOpen = (): void => {
      if (!destroyed) {
        onNetworkStatus?.("connected");
      }
    };
    const handleDisconnected = (): void => {
      if (!destroyed) {
        onNetworkStatus?.("disconnected");
      }
    };

    socket.addEventListener("open", handleOpen);
    socket.addEventListener("close", handleDisconnected);
    socket.addEventListener("error", handleDisconnected);

    detachSocketListeners = () => {
      socket.removeEventListener("open", handleOpen);
      socket.removeEventListener("close", handleDisconnected);
      socket.removeEventListener("error", handleDisconnected);
    };

    if (socket.readyState === WebSocket.OPEN) {
      handleOpen();
    } else if (
      socket.readyState === WebSocket.CLOSING ||
      socket.readyState === WebSocket.CLOSED
    ) {
      handleDisconnected();
    }
  };

  // v86 constructs `emulator.network_adapter` asynchronously once wasm loads (before
  // `emulator-ready` fires), so hook idempotently both upfront and on `emulator-ready`.
  const hookNetworkAdapter = (): void => {
    const adapter = emulator.network_adapter;
    if (!adapter || adapter === hookedAdapter) {
      return;
    }
    hookedAdapter = adapter;

    const boundRegisterWs =
      typeof adapter.register_ws === "function"
        ? adapter.register_ws.bind(adapter)
        : null;
    originalRegisterWs = boundRegisterWs;

    if (boundRegisterWs) {
      // Also blocks v86's internal 10s onclose timer from reconnecting after destroy()
      // or clobbering an already connecting/open socket replaced by reconnectNetwork().
      adapter.register_ws = (url: string): void => {
        if (destroyed) {
          return;
        }
        const existing = adapter.wispws;
        if (
          existing &&
          (existing.readyState === WebSocket.OPEN ||
            existing.readyState === WebSocket.CONNECTING)
        ) {
          return;
        }
        boundRegisterWs(url);
        attachSocketListeners(adapter.wispws);
      };
      attachSocketListeners(adapter.wispws);
    }

    // Intercept guest UDP:53 DNS queries before v86's built-in DoH handler tries to fetch
    // https://cloudflare-dns.com/dns-query (which is blocked by our strict CSP connect-src)
    // and forward them to our same-origin authenticated arch-wisp DoH endpoint instead.
    const originalSend =
      typeof adapter.send === "function" ? adapter.send.bind(adapter) : null;
    const receiveFrame =
      typeof adapter.receive === "function" ? adapter.receive.bind(adapter) : null;

    if (originalSend && receiveFrame) {
      adapter.send = (frame: Uint8Array): void => {
        if (destroyed) {
          return;
        }
        const dnsQuery = extractDnsQueryFrame(frame);
        if (!dnsQuery) {
          originalSend(frame);
          return;
        }
        void (async () => {
          try {
            const body = new Uint8Array(dnsQuery.dnsPayload.byteLength);
            body.set(dnsQuery.dnsPayload);
            const response = await fetch(dnsQueryUrl, {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/dns-message" },
              body,
            });
            if (destroyed || !response.ok) {
              return;
            }
            const dnsReply = new Uint8Array(await response.arrayBuffer());
            if (!destroyed && dnsReply.byteLength >= DNS_MIN_HEADER_BYTES) {
              receiveFrame(buildDnsReplyFrame(dnsQuery, dnsReply));
            }
          } catch {
            // Transient DNS failures are ignored; the guest resolver retries automatically.
          }
        })();
      };
    }
  };

  hookNetworkAdapter();

  const handleSerialByte = (byte: number): void => {
    if (!destroyed) {
      onSerialByte(byte);
    }
  };

  const handleDownloadError = (event: { file_name: string }): void => {
    if (!destroyed) {
      onError?.(new Error(`Failed to load Arch VM asset: ${event.file_name}`));
    }
  };

  const handleEmulatorReady = (): void => {
    hookNetworkAdapter();
    void (async () => {
      try {
        if (destroyed) {
          return;
        }
        if (initialState) {
          await emulator.restore_state(initialState);
          if (destroyed) {
            return;
          }
          await emulator.run();
        }
        if (!destroyed) {
          onEmulatorReady?.();
        }
      } catch (err) {
        if (!destroyed) {
          onError?.(toError(err));
        }
      }
    })();
  };

  emulator.add_listener("serial0-output-byte", handleSerialByte);
  emulator.add_listener("download-error", handleDownloadError);
  emulator.add_listener("emulator-ready", handleEmulatorReady);

  return {
    saveState(): Promise<ArrayBuffer> {
      return emulator.save_state();
    },
    restoreState(raw: ArrayBuffer): Promise<void> {
      return emulator.restore_state(raw);
    },
    sendSerialInput(data: string): void {
      if (!destroyed) {
        emulator.serial0_send(data);
      }
    },
    reconnectNetwork(): void {
      hookNetworkAdapter();
      if (destroyed || !hookedAdapter || !originalRegisterWs) {
        return;
      }
      const currentSocket = hookedAdapter.wispws;
      detachSocketListeners?.();
      detachSocketListeners = null;

      if (currentSocket) {
        currentSocket.onclose = null;
        currentSocket.onmessage = null;
        try {
          currentSocket.close();
        } catch {
          // Ignore close errors while replacing a broken socket.
        }
        hookedAdapter.wispws = null;
      }

      onNetworkStatus?.("disconnected");
      originalRegisterWs(relayUrl);
      attachSocketListeners(hookedAdapter.wispws);
    },
    stop(): Promise<void> {
      return emulator.stop();
    },
    run(): Promise<void> {
      return emulator.run();
    },
    async destroy(): Promise<void> {
      if (destroyed) {
        return;
      }
      destroyed = true;
      detachSocketListeners?.();
      detachSocketListeners = null;
      emulator.remove_listener("serial0-output-byte", handleSerialByte);
      emulator.remove_listener("download-error", handleDownloadError);
      emulator.remove_listener("emulator-ready", handleEmulatorReady);
      await emulator.destroy();
    },
  };
}
