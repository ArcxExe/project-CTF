import type { V86 } from "v86";
import type { ArchVmManifest } from "../model/archVmTypes";

const ARCH_VM_RUNTIME_BASE = "/arch-vm-runtime";
const V86_WASM_PATH = `${ARCH_VM_RUNTIME_BASE}/v86.wasm`;
const DEFAULT_BIOS_URL = "/arch-vm/seabios.bin";
const DEFAULT_VGA_BIOS_URL = "/arch-vm/vgabios.bin";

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

export async function createV86ArchController(
  options: CreateV86ArchControllerOptions,
): Promise<ArchVmController> {
  const {
    manifest,
    relayUrl,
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

  const wispAdapter = emulator.network_adapter;
  const originalRegisterWs =
    typeof wispAdapter?.register_ws === "function"
      ? wispAdapter.register_ws.bind(wispAdapter)
      : null;

  if (wispAdapter && originalRegisterWs) {
    // Also blocks v86's internal 10s onclose timer from reconnecting after destroy()
    // or clobbering an already connecting/open socket replaced by reconnectNetwork().
    wispAdapter.register_ws = (url: string): void => {
      if (destroyed) {
        return;
      }
      const existing = wispAdapter.wispws;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN ||
          existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      originalRegisterWs(url);
      attachSocketListeners(wispAdapter.wispws);
    };
    attachSocketListeners(wispAdapter.wispws);
  }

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
      if (destroyed || !wispAdapter || !originalRegisterWs) {
        return;
      }
      const currentSocket = wispAdapter.wispws;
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
        wispAdapter.wispws = null;
      }

      onNetworkStatus?.("disconnected");
      originalRegisterWs(relayUrl);
      attachSocketListeners(wispAdapter.wispws);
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
