import {
  AlertTriangle,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Terminal,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  ArchStorageQuotaError,
  createArchSnapshotStore,
  type ArchSnapshotStore,
} from "@/features/arch-vm/lib/archSnapshotStore";
import {
  MAX_ARCH_STATE_FILE_BYTES,
  buildArchStateFilename,
  compressStateBytes,
  decodeArchStateFile,
  decompressStateBytes,
  encodeArchStateFile,
} from "@/features/arch-vm/lib/archStateCodec";
import {
  ArchManifestMissingError,
  fetchArchManifest,
  resolveWispRelayUrl,
} from "@/features/arch-vm/lib/archVmConfig";
import {
  createV86ArchController,
  type ArchVmController,
} from "@/features/arch-vm/lib/v86Runtime";
import type {
  ArchSnapshotRecord,
  ArchVmManifest,
} from "@/features/arch-vm/model/archVmTypes";
import {
  ArchVmTerminal,
  type ArchVmTerminalHandle,
} from "@/features/arch-vm/ui/ArchVmTerminal";
import { useAuthStore } from "@/features/auth/model/authStore";
import { cn } from "@/shared/lib/cn";
import { authApi } from "@/shared/api/services/auth";
import type { User } from "@/shared/types/user";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";

type PageMode =
  | "booting"
  | "missing"
  | "error"
  | "choice-compatible"
  | "choice-outdated"
  | "running";

type VmStatus = "loading" | "running" | "saving" | "error";
type NetworkStatus = "connected" | "disconnected";

interface InlineNotice {
  variant: "error" | "warning";
  message: string;
  showDownloadAction?: boolean;
}

const VM_STATUS_META: Record<VmStatus, { label: string; dotClass: string; badgeClass: string }> = {
  loading: {
    label: "Загрузка",
    dotClass: "bg-[#1793d1] animate-pulse",
    badgeClass: "border-[#1793d1]/40 bg-[#1793d1]/10 text-[#6cc6f5]",
  },
  running: {
    label: "Работает",
    dotClass: "bg-emerald-400",
    badgeClass: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  saving: {
    label: "Сохранение...",
    dotClass: "bg-amber-400 animate-pulse",
    badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  },
  error: {
    label: "Ошибка",
    dotClass: "bg-rose-400",
    badgeClass: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  },
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function formatSavedAt(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return date.toLocaleString("ru-RU");
}

function formatByteSize(byteLength: number): string {
  if (byteLength < 1024) {
    return `${byteLength} Б`;
  }
  if (byteLength < 1024 * 1024) {
    return `${(byteLength / 1024).toFixed(1)} КБ`;
  }
  if (byteLength < 1024 * 1024 * 1024) {
    return `${(byteLength / (1024 * 1024)).toFixed(1)} МБ`;
  }
  return `${(byteLength / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export const ArchVmPage = () => {
  const navigate = useNavigate();
  const storeUser = useAuthStore((s) => s.currentUser);
  const pushToast = useToastStore((s) => s.push);

  const [pageMode, setPageMode] = useState<PageMode>("booting");
  const [vmStatus, setVmStatus] = useState<VmStatus>("loading");
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>("disconnected");
  const [manifest, setManifest] = useState<ArchVmManifest | null>(null);
  const [activeUser, setActiveUser] = useState<User | null>(null);
  const [pendingSnapshot, setPendingSnapshot] = useState<ArchSnapshotRecord | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overlayError, setOverlayError] = useState<string | null>(null);
  const [notice, setNotice] = useState<InlineNotice | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isReconnectingNetwork, setIsReconnectingNetwork] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isExitModalOpen, setIsExitModalOpen] = useState(false);
  const [isBusyAction, setIsBusyAction] = useState(false);
  const [hasController, setHasController] = useState(false);

  const terminalRef = useRef<ArchVmTerminalHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<ArchVmController | null>(null);
  const storeRef = useRef<ArchSnapshotStore | null>(null);
  const mountedRef = useRef(true);
  const bootIdRef = useRef(0);
  const busyTokenRef = useRef(0);
  const isBusyActionRef = useRef(false);
  const downloadCurrentStateRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const effectiveRole = activeUser?.role ?? storeUser?.role ?? "participant";
  const dashboardPath =
    effectiveRole === "admin" ? "/admin/dashboard" : "/participant/dashboard";

  const getStore = useCallback((): ArchSnapshotStore => {
    if (!storeRef.current) {
      storeRef.current = createArchSnapshotStore();
    }
    return storeRef.current;
  }, []);

  const destroyCurrentController = useCallback(async () => {
    const existing = controllerRef.current;
    controllerRef.current = null;
    setHasController(false);
    if (existing) {
      await existing.destroy();
    }
  }, []);

  const startVm = useCallback(
    async (
      targetManifest: ArchVmManifest,
      options: { initialState?: ArrayBuffer; markDirty?: boolean } = {},
    ) => {
      const thisBootId = ++bootIdRef.current;

      setOverlayError(null);
      setErrorMessage(null);
      setNotice(null);
      setPendingSnapshot(null);
      setPageMode("running");
      setVmStatus("loading");
      setNetworkStatus("disconnected");
      setHasUnsavedChanges(Boolean(options.markDirty));
      terminalRef.current?.clear();

      await destroyCurrentController();
      if (!mountedRef.current || bootIdRef.current !== thisBootId) {
        return;
      }

      const relayUrl = resolveWispRelayUrl();

      try {
        const controller = await createV86ArchController({
          manifest: targetManifest,
          relayUrl,
          initialState: options.initialState,
          onSerialByte(byte) {
            if (mountedRef.current && bootIdRef.current === thisBootId) {
              terminalRef.current?.writeBytes(byte);
            }
          },
          onEmulatorReady() {
            if (mountedRef.current && bootIdRef.current === thisBootId) {
              setVmStatus("running");
              terminalRef.current?.focus();
            }
          },
          onNetworkStatus(status) {
            if (mountedRef.current && bootIdRef.current === thisBootId) {
              setNetworkStatus(status);
            }
          },
          onError(err) {
            if (!mountedRef.current || bootIdRef.current !== thisBootId) {
              return;
            }
            const message = getErrorMessage(err, "Неизвестная ошибка эмулятора.");
            setVmStatus("error");
            setErrorMessage(message);
            setNotice({ variant: "error", message });
            pushToast({
              title: "Ошибка Arch Linux VM",
              description: message,
              variant: "error",
            });
          },
        });

        if (!mountedRef.current || bootIdRef.current !== thisBootId) {
          await controller.destroy();
          return;
        }

        controllerRef.current = controller;
        setHasController(true);
      } catch (err) {
        if (!mountedRef.current || bootIdRef.current !== thisBootId) {
          return;
        }
        const message = getErrorMessage(err, "Не удалось запустить эмулятор Arch Linux.");
        setVmStatus("error");
        setErrorMessage(message);
        setPageMode("error");
        pushToast({
          title: "Ошибка запуска ВМ",
          description: message,
          variant: "error",
        });
      }
    },
    [destroyCurrentController, pushToast],
  );

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    const store = createArchSnapshotStore();
    storeRef.current = store;

    void (async () => {
      try {
        const loadedManifest = await fetchArchManifest();
        if (cancelled || !mountedRef.current) {
          return;
        }
        setManifest(loadedManifest);

        const user = await authApi.getCurrentUser();
        if (cancelled || !mountedRef.current) {
          return;
        }
        setActiveUser(user);

        const snapshot = await store.loadSnapshot(user.id);
        if (cancelled || !mountedRef.current) {
          return;
        }

        if (!snapshot) {
          await startVm(loadedManifest);
          if (cancelled || !mountedRef.current) {
            return;
          }
          return;
        }

        setPendingSnapshot(snapshot);
        setVmStatus("loading");
        if (snapshot.imageVersion === loadedManifest.imageVersion) {
          setPageMode("choice-compatible");
        } else {
          setPageMode("choice-outdated");
        }
      } catch (err) {
        if (cancelled || !mountedRef.current) {
          return;
        }
        if (err instanceof ArchManifestMissingError) {
          setVmStatus("error");
          setPageMode("missing");
          setErrorMessage("Образ Arch Linux не установлен на сервере");
          return;
        }
        setVmStatus("error");
        setPageMode("error");
        setErrorMessage(
          getErrorMessage(err, "Не удалось загрузить конфигурацию Arch Linux VM."),
        );
      }
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      bootIdRef.current += 1;
      const activeController = controllerRef.current;
      controllerRef.current = null;
      if (activeController) {
        void activeController.destroy();
      }
    };
  }, [startVm]);

  useEffect(() => {
    const shouldWarn =
      (vmStatus === "running" || vmStatus === "saving") && hasUnsavedChanges;
    if (!shouldWarn) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [vmStatus, hasUnsavedChanges]);

  const handleTerminalData = useCallback((data: string) => {
    const controller = controllerRef.current;
    if (!controller) {
      return;
    }
    controller.sendSerialInput(data);
    setHasUnsavedChanges(true);
  }, []);

  const handleResumeSnapshot = useCallback(async () => {
    if (!manifest || !pendingSnapshot) {
      return;
    }
    setOverlayError(null);
    setIsBusyAction(true);
    try {
      const rawState = await decompressStateBytes(
        new Uint8Array(pendingSnapshot.payload),
        pendingSnapshot.compressed,
      );
      if (!mountedRef.current) {
        return;
      }
      await startVm(manifest, { initialState: rawState });
    } catch (err) {
      if (mountedRef.current) {
        const message = getErrorMessage(
          err,
          "Не удалось восстановить сохранённый снапшот. Попробуйте запустить чистый образ.",
        );
        setOverlayError(message);
        pushToast({
          title: "Ошибка восстановления сессии",
          description: message,
          variant: "error",
        });
      }
    } finally {
      if (mountedRef.current) {
        setIsBusyAction(false);
      }
    }
  }, [manifest, pendingSnapshot, pushToast, startVm]);

  const handleStartClean = useCallback(async () => {
    if (!manifest) {
      return;
    }
    setIsBusyAction(true);
    try {
      await startVm(manifest);
    } finally {
      if (mountedRef.current) {
        setIsBusyAction(false);
      }
    }
  }, [manifest, startVm]);

  const handleDownloadOutdatedSnapshot = useCallback(() => {
    if (!pendingSnapshot) {
      return;
    }
    try {
      const blob = encodeArchStateFile(
        {
          version: 1,
          imageVersion: pendingSnapshot.imageVersion,
          savedAt: pendingSnapshot.savedAt,
          compressed: pendingSnapshot.compressed,
        },
        new Uint8Array(pendingSnapshot.payload),
      );
      const savedDate = new Date(pendingSnapshot.savedAt);
      const filename = buildArchStateFilename(
        Number.isNaN(savedDate.getTime()) ? new Date() : savedDate,
      );
      triggerBlobDownload(blob, filename);
      pushToast({
        title: "Файл состояния скачан",
        description: filename,
        variant: "success",
      });
    } catch (err) {
      pushToast({
        title: "Не удалось скачать .archstate",
        description: getErrorMessage(err, "Ошибка упаковки файла состояния."),
        variant: "error",
      });
    }
  }, [pendingSnapshot, pushToast]);

  const handleDownloadCurrentState = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || !manifest || vmStatus !== "running" || isBusyActionRef.current) {
      return;
    }

    const thisBootId = bootIdRef.current;
    const isStillCurrent = () =>
      mountedRef.current &&
      bootIdRef.current === thisBootId &&
      controllerRef.current === controller;
    const token = ++busyTokenRef.current;

    isBusyActionRef.current = true;
    setIsBusyAction(true);
    setVmStatus("saving");
    try {
      const rawState = await controller.saveState();
      if (!isStillCurrent()) {
        return;
      }
      const { bytes, compressed } = await compressStateBytes(rawState);
      if (!isStillCurrent()) {
        return;
      }
      const blob = encodeArchStateFile(
        {
          version: 1,
          imageVersion: manifest.imageVersion,
          savedAt: new Date().toISOString(),
          compressed,
        },
        bytes,
      );
      const filename = buildArchStateFilename();
      triggerBlobDownload(blob, filename);
      setVmStatus("running");
      setNotice(null);
      pushToast({
        title: "Файл состояния скачан",
        description: filename,
        variant: "success",
      });
    } catch (err) {
      if (isStillCurrent()) {
        setVmStatus("running");
        const message = getErrorMessage(err, "Не удалось экспортировать состояние ВМ.");
        setNotice({ variant: "error", message });
        pushToast({
          title: "Ошибка скачивания .archstate",
          description: message,
          variant: "error",
        });
      }
    } finally {
      if (busyTokenRef.current === token) {
        isBusyActionRef.current = false;
        if (mountedRef.current) {
          setIsBusyAction(false);
        }
      }
    }
  }, [manifest, pushToast, vmStatus]);

  useEffect(() => {
    downloadCurrentStateRef.current = handleDownloadCurrentState;
  }, [handleDownloadCurrentState]);

  const handleSaveSnapshot = useCallback(async () => {
    const controller = controllerRef.current;
    if (
      !controller ||
      !manifest ||
      !activeUser ||
      vmStatus !== "running" ||
      isBusyActionRef.current
    ) {
      return;
    }

    const thisBootId = bootIdRef.current;
    const isStillCurrent = () =>
      mountedRef.current &&
      bootIdRef.current === thisBootId &&
      controllerRef.current === controller;
    const token = ++busyTokenRef.current;

    isBusyActionRef.current = true;
    setIsBusyAction(true);
    setNotice(null);
    setVmStatus("saving");

    try {
      const rawState = await controller.saveState();
      if (!isStillCurrent()) {
        return;
      }
      const { bytes, compressed } = await compressStateBytes(rawState);
      if (!isStillCurrent()) {
        return;
      }
      const payload = toExactArrayBuffer(bytes);

      const record: ArchSnapshotRecord = {
        userId: activeUser.id,
        imageVersion: manifest.imageVersion,
        savedAt: new Date().toISOString(),
        compressed,
        byteLength: payload.byteLength,
        payload,
      };

      await getStore().saveSnapshot(record);
      if (!isStillCurrent()) {
        return;
      }

      setHasUnsavedChanges(false);
      setVmStatus("running");
      pushToast({
        title: "Сессия сохранена",
        description: `Размер: ${formatByteSize(record.byteLength)}`,
        variant: "success",
      });
    } catch (err) {
      if (!isStillCurrent()) {
        return;
      }
      setVmStatus("running");

      if (err instanceof ArchStorageQuotaError) {
        setNotice({
          variant: "error",
          message: err.message,
          showDownloadAction: true,
        });
        pushToast({
          title: "Недостаточно места в хранилище браузера",
          description: "Скачайте файл .archstate, чтобы не потерять прогресс.",
          actionLabel: "Скачать .archstate",
          onClick: () => {
            void downloadCurrentStateRef.current();
          },
          variant: "error",
        });
        return;
      }

      const message = getErrorMessage(err, "Не удалось сохранить состояние в браузере.");
      setNotice({ variant: "error", message });
      pushToast({
        title: "Ошибка сохранения",
        description: message,
        variant: "error",
      });
    } finally {
      if (busyTokenRef.current === token) {
        isBusyActionRef.current = false;
        if (mountedRef.current) {
          setIsBusyAction(false);
        }
      }
    }
  }, [activeUser, getStore, manifest, pushToast, vmStatus]);

  const handleImportButtonClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleImportFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file || !manifest || isBusyActionRef.current) {
        return;
      }

      if (file.size > MAX_ARCH_STATE_FILE_BYTES) {
        const message = `Файл .archstate слишком большой (${formatByteSize(file.size)}). Максимальный размер: ${formatByteSize(MAX_ARCH_STATE_FILE_BYTES)}.`;
        setNotice({ variant: "error", message });
        pushToast({
          title: "Слишком большой файл .archstate",
          description: message,
          variant: "error",
        });
        return;
      }

      const thisBootId = bootIdRef.current;
      const controller = controllerRef.current;
      const isStillCurrent = () =>
        mountedRef.current &&
        bootIdRef.current === thisBootId &&
        controllerRef.current === controller;
      const token = ++busyTokenRef.current;

      isBusyActionRef.current = true;
      setIsBusyAction(true);
      setNotice(null);

      try {
        let rawState: ArrayBuffer;
        try {
          const buffer = await file.arrayBuffer();
          if (!isStillCurrent()) {
            return;
          }
          const { meta, payload } = decodeArchStateFile(buffer);
          if (meta.imageVersion !== manifest.imageVersion) {
            const message = `Версия образа в файле (${meta.imageVersion}) не совпадает с текущей версией сервера (${manifest.imageVersion}).`;
            setNotice({ variant: "error", message });
            pushToast({
              title: "Несовместимый файл .archstate",
              description: message,
              variant: "error",
            });
            return;
          }
          const maxDecompressedBytes = Math.max(
            manifest.memorySizeMb * 1024 * 1024 * 3,
            1024 * 1024 * 1024,
          );
          rawState = await decompressStateBytes(payload, meta.compressed, {
            maxBytes: maxDecompressedBytes,
          });
          if (!isStillCurrent()) {
            return;
          }
        } catch (err) {
          if (!isStillCurrent()) {
            return;
          }
          const message = getErrorMessage(
            err,
            "Не удалось прочитать файл .archstate: повреждён или неверный формат.",
          );
          setNotice({ variant: "error", message });
          pushToast({
            title: "Ошибка импорта .archstate",
            description: message,
            variant: "error",
          });
          return;
        }

        if (!controller) {
          await startVm(manifest, { initialState: rawState, markDirty: true });
          return;
        }

        setVmStatus("loading");
        try {
          await controller.stop();
          if (!isStillCurrent()) {
            return;
          }
          await controller.restoreState(rawState);
          if (!isStillCurrent()) {
            return;
          }
          await controller.run();
          if (!isStillCurrent()) {
            return;
          }
          setVmStatus("running");
          setHasUnsavedChanges(true);
          terminalRef.current?.focus();
          pushToast({
            title: "Состояние загружено",
            description: file.name,
            variant: "success",
          });
        } catch (err) {
          if (!isStillCurrent()) {
            return;
          }
          const message = getErrorMessage(
            err,
            "Не удалось применить загруженное состояние к ВМ.",
          );
          setVmStatus("error");
          setErrorMessage(message);
          setNotice({ variant: "error", message });
          pushToast({
            title: "Ошибка восстановления .archstate",
            description: message,
            variant: "error",
          });
        }
      } finally {
        if (busyTokenRef.current === token) {
          isBusyActionRef.current = false;
          if (mountedRef.current) {
            setIsBusyAction(false);
          }
        }
      }
    },
    [manifest, pushToast, startVm],
  );

  const handleConfirmReset = useCallback(async () => {
    setIsResetModalOpen(false);
    if (!manifest) {
      return;
    }

    setIsBusyAction(true);
    try {
      if (activeUser) {
        await getStore().deleteSnapshot(activeUser.id);
      }
      if (!mountedRef.current) {
        return;
      }
      await startVm(manifest);
      if (mountedRef.current) {
        pushToast({
          title: "Сессия сброшена",
          description: "Запускается чистый образ Arch Linux.",
          variant: "info",
        });
      }
    } catch (err) {
      if (mountedRef.current) {
        const message = getErrorMessage(err, "Не удалось удалить сохранённый снапшот.");
        setNotice({ variant: "error", message });
        pushToast({
          title: "Ошибка сброса",
          description: message,
          variant: "error",
        });
      }
    } finally {
      if (mountedRef.current) {
        setIsBusyAction(false);
      }
    }
  }, [activeUser, getStore, manifest, pushToast, startVm]);

  const handleReconnectNetwork = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller || isReconnectingNetwork) {
      return;
    }

    setIsReconnectingNetwork(true);
    try {
      await authApi.getCurrentUser();
      if (mountedRef.current && controllerRef.current === controller) {
        controller.reconnectNetwork();
        pushToast({
          title: "Переподключение сети...",
          variant: "info",
        });
      }
    } catch (err) {
      if (mountedRef.current) {
        pushToast({
          title: "Не удалось переподключить сеть",
          description: getErrorMessage(err, "Проверьте авторизацию и повторите попытку."),
          variant: "error",
        });
      }
    } finally {
      if (mountedRef.current) {
        setIsReconnectingNetwork(false);
      }
    }
  }, [isReconnectingNetwork, pushToast]);

  const handleExitClick = useCallback(() => {
    const shouldConfirm =
      (vmStatus === "running" || vmStatus === "saving") && hasUnsavedChanges;
    if (shouldConfirm) {
      setIsExitModalOpen(true);
      return;
    }
    navigate(dashboardPath);
  }, [dashboardPath, hasUnsavedChanges, navigate, vmStatus]);

  const statusMeta = VM_STATUS_META[vmStatus];
  const isVmRunning = pageMode === "running" && vmStatus === "running";
  const canReconnect = pageMode === "running" && hasController;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b1016] text-slate-100">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0f1720] px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-100">
            <Terminal className="h-4 w-4 text-[#1793d1]" aria-hidden="true" />
            <span>Arch Linux</span>
          </div>

          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
              statusMeta.badgeClass,
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dotClass)} aria-hidden="true" />
            {statusMeta.label}
          </span>

          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                networkStatus === "connected"
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                  : "border-slate-700 bg-slate-800/80 text-slate-300",
              )}
            >
              {networkStatus === "connected" ? (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              {networkStatus === "connected" ? "Сеть: Wisp" : "Офлайн"}
            </span>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canReconnect || isReconnectingNetwork}
              onClick={() => {
                void handleReconnectNetwork();
              }}
              className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isReconnectingNetwork && "animate-spin")}
                aria-hidden="true"
              />
              Переподключить сеть
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".archstate"
            className="hidden"
            onChange={(event) => {
              void handleImportFile(event);
            }}
          />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isVmRunning || isBusyAction}
            onClick={() => {
              void handleSaveSnapshot();
            }}
            className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Сохранить
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isVmRunning || isBusyAction}
            onClick={() => {
              void handleDownloadCurrentState();
            }}
            className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Скачать .archstate
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!manifest || vmStatus === "saving" || isBusyAction}
            onClick={handleImportButtonClick}
            className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Загрузить .archstate
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!manifest || vmStatus === "saving" || isBusyAction}
            onClick={() => setIsResetModalOpen(true)}
            className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Сбросить
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleExitClick}
            className="border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Выйти
          </Button>
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0b1016]">
        {notice && (
          <div
            role="alert"
            className={cn(
              "z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs sm:text-sm",
              notice.variant === "error"
                ? "border-rose-500/40 bg-rose-950/70 text-rose-100"
                : "border-amber-500/40 bg-amber-950/70 text-amber-100",
            )}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice.message}</span>
            </div>
            <div className="flex items-center gap-2">
              {notice.showDownloadAction && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!isVmRunning}
                  onClick={() => {
                    void handleDownloadCurrentState();
                  }}
                  className="border-rose-400/50 bg-rose-900/60 text-rose-50 hover:bg-rose-800/80"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Скачать .archstate
                </Button>
              )}
              <button
                type="button"
                aria-label="Скрыть уведомление"
                onClick={() => setNotice(null)}
                className="rounded p-1 text-current/80 hover:bg-white/10 hover:text-current"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          <ArchVmTerminal
            ref={terminalRef}
            onData={handleTerminalData}
            className="h-full w-full"
          />

          {pageMode !== "running" && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0b1016]/90 p-4 backdrop-blur-sm">
              {pageMode === "booting" && (
                <div className="flex max-w-md flex-col items-center gap-3 rounded-md border border-slate-800 bg-[#0f1720] px-6 py-8 text-center shadow-2xl">
                  <Loader2 className="h-7 w-7 animate-spin text-[#1793d1]" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-100">
                    Подготовка образа Arch Linux...
                  </p>
                </div>
              )}

              {(pageMode === "missing" || pageMode === "error") && (
                <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-md border border-slate-800 bg-[#0f1720] p-6 text-center shadow-2xl">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/10 text-rose-300">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h1 className="text-base font-semibold text-slate-100">
                      {pageMode === "missing"
                        ? "Образ Arch Linux не установлен на сервере"
                        : "Не удалось запустить Arch Linux VM"}
                    </h1>
                    {pageMode === "error" && errorMessage && (
                      <p className="text-sm text-slate-300">{errorMessage}</p>
                    )}
                    {pageMode === "missing" && (
                      <p className="text-sm text-slate-400">
                        Обратитесь к администратору стенда или вернитесь на дашборд.
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => navigate(dashboardPath)}
                  >
                    Вернуться на дашборд
                  </Button>
                </div>
              )}

              {pageMode === "choice-compatible" && pendingSnapshot && manifest && (
                <div className="flex w-full max-w-lg flex-col gap-4 rounded-md border border-slate-800 bg-[#0f1720] p-6 shadow-2xl">
                  <div className="space-y-1">
                    <h1 className="text-base font-semibold text-slate-100">
                      Найдена сохранённая сессия
                    </h1>
                    <p className="text-sm text-slate-300">
                      Сохранён снапшот от{" "}
                      <span className="font-medium text-slate-100">
                        {formatSavedAt(pendingSnapshot.savedAt)}
                      </span>{" "}
                      ({formatByteSize(pendingSnapshot.byteLength)}, версия образа{" "}
                      <code className="rounded bg-slate-800 px-1 py-0.5 text-xs text-sky-300">
                        {pendingSnapshot.imageVersion}
                      </code>
                      ).
                    </p>
                  </div>

                  {overlayError && (
                    <div
                      role="alert"
                      className="rounded border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-100"
                    >
                      {overlayError}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusyAction}
                      onClick={() => {
                        void handleStartClean();
                      }}
                      className="border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                    >
                      Запустить чистый образ
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isBusyAction}
                      onClick={() => {
                        void handleResumeSnapshot();
                      }}
                    >
                      Продолжить сохранённую сессию
                    </Button>
                  </div>
                </div>
              )}

              {pageMode === "choice-outdated" && pendingSnapshot && manifest && (
                <div className="flex w-full max-w-lg flex-col gap-4 rounded-md border border-amber-500/40 bg-[#0f1720] p-6 shadow-2xl">
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <h1 className="text-base font-semibold text-amber-100">
                        Сохранённая сессия устарела
                      </h1>
                      <p className="text-sm text-slate-300">
                        Версия образа снапшота (
                        <code className="rounded bg-slate-800 px-1 py-0.5 text-xs text-amber-300">
                          {pendingSnapshot.imageVersion}
                        </code>
                        ) не совпадает с текущей версией образа на сервере (
                        <code className="rounded bg-slate-800 px-1 py-0.5 text-xs text-sky-300">
                          {manifest.imageVersion}
                        </code>
                        ). Сохраните старый снимок при необходимости или запустите чистый образ.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isBusyAction}
                      onClick={handleDownloadOutdatedSnapshot}
                      className="border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Скачать старый .archstate
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={isBusyAction}
                      onClick={() => {
                        void handleStartClean();
                      }}
                    >
                      Запустить чистый образ
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <Modal
        open={isResetModalOpen}
        title="Сбросить сессию Arch Linux?"
        onClose={() => setIsResetModalOpen(false)}
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          Сохранённый снапшот в хранилище браузера будет удалён, а виртуальная машина
          перезапустится с чистого образа. Все несохранённые данные будут потеряны.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsResetModalOpen(false)}
          >
            Отмена
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              void handleConfirmReset();
            }}
          >
            Сбросить и перезапустить
          </Button>
        </div>
      </Modal>

      <Modal
        open={isExitModalOpen}
        title="Выйти без сохранения?"
        onClose={() => setIsExitModalOpen(false)}
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          В текущей сессии Arch Linux есть несохранённые изменения. Вы уверены, что хотите
          выйти на дашборд?
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsExitModalOpen(false)}
          >
            Остаться
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setIsExitModalOpen(false);
              navigate(dashboardPath);
            }}
          >
            Выйти без сохранения
          </Button>
        </div>
      </Modal>
    </div>
  );
};

export default ArchVmPage;
