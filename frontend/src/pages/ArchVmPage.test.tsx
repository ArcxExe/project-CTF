import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { forwardRef, StrictMode, useImperativeHandle } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import type { ArchSnapshotStore } from "@/features/arch-vm/lib/archSnapshotStore";
import {
  MAX_ARCH_STATE_FILE_BYTES,
  encodeArchStateFile,
} from "@/features/arch-vm/lib/archStateCodec";
import type { ArchVmController } from "@/features/arch-vm/lib/v86Runtime";
import type { ArchSnapshotRecord, ArchVmManifest } from "@/features/arch-vm/model/archVmTypes";
import { useAuthStore } from "@/features/auth/model/authStore";
import type { User } from "@/shared/types/user";

const mockFetchArchManifest = vi.fn();
const mockResolveWispRelayUrl = vi.fn(() => "wisp://localhost:3000/ws/arch-wisp/");
const mockCreateV86ArchController = vi.fn();
const mockGetCurrentUser = vi.fn();
const mockLoadSnapshot = vi.fn<ArchSnapshotStore["loadSnapshot"]>();
const mockSaveSnapshot = vi.fn<ArchSnapshotStore["saveSnapshot"]>();
const mockDeleteSnapshot = vi.fn<ArchSnapshotStore["deleteSnapshot"]>();
const mockTerminalWriteBytes = vi.fn();
const mockTerminalWriteText = vi.fn();
const mockTerminalClear = vi.fn();
const mockTerminalFocus = vi.fn();
let latestTerminalOnData: ((data: string) => void) | undefined;

vi.mock("@/features/arch-vm/lib/archVmConfig", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/arch-vm/lib/archVmConfig")>();
  return {
    ...actual,
    fetchArchManifest: (...args: unknown[]) => mockFetchArchManifest(...args),
    resolveWispRelayUrl: () => mockResolveWispRelayUrl(),
  };
});

vi.mock("@/features/arch-vm/lib/v86Runtime", () => ({
  createV86ArchController: (...args: unknown[]) => mockCreateV86ArchController(...args),
}));

vi.mock("@/features/arch-vm/lib/archSnapshotStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/arch-vm/lib/archSnapshotStore")>();
  return {
    ...actual,
    createArchSnapshotStore: (): ArchSnapshotStore => ({
      loadSnapshot: mockLoadSnapshot,
      saveSnapshot: mockSaveSnapshot,
      deleteSnapshot: mockDeleteSnapshot,
    }),
  };
});

vi.mock("@/shared/api/services/auth", () => ({
  authApi: {
    getCurrentUser: () => mockGetCurrentUser(),
  },
}));

vi.mock("@/features/arch-vm/ui/ArchVmTerminal", () => ({
  ArchVmTerminal: forwardRef(function MockArchVmTerminal(
    props: { onData?: (data: string) => void; className?: string },
    ref,
  ) {
    latestTerminalOnData = props.onData;
    useImperativeHandle(ref, () => ({
      writeBytes: mockTerminalWriteBytes,
      writeText: mockTerminalWriteText,
      clear: mockTerminalClear,
      focus: mockTerminalFocus,
    }));
    return <div data-testid="arch-terminal" className={props.className} />;
  }),
}));

import { ArchStorageQuotaError } from "@/features/arch-vm/lib/archSnapshotStore";
import { ArchManifestMissingError } from "@/features/arch-vm/lib/archVmConfig";
import { ArchVmPage } from "./ArchVmPage";

const MANIFEST: ArchVmManifest = {
  imageVersion: "2026.12.29-1",
  builtAt: "2026-12-29T08:00:00Z",
  diskSizeBytes: 536_870_912,
  memorySizeMb: 256,
  kernelUrl: "/arch-vm/vmlinuz",
  initrdUrl: "/arch-vm/initramfs.img",
  diskUrl: "/arch-vm/arch.img",
  cmdline: "console=ttyS0 root=/dev/sda rw",
};

const PARTICIPANT_USER: User = {
  id: "user-42",
  fullName: "Студент Тест",
  email: "student@example.com",
  role: "participant",
  isBlocked: false,
  status: "active",
};

const ADMIN_USER: User = {
  id: "admin-1",
  fullName: "Админ Тест",
  email: "admin@example.com",
  role: "admin",
  isBlocked: false,
  status: "active",
};

function makeController(): ArchVmController {
  return {
    saveState: vi.fn<ArchVmController["saveState"]>().mockResolvedValue(new Uint8Array([1, 2, 3, 4]).buffer),
    restoreState: vi.fn<ArchVmController["restoreState"]>().mockResolvedValue(undefined),
    sendSerialInput: vi.fn<ArchVmController["sendSerialInput"]>(),
    reconnectNetwork: vi.fn<ArchVmController["reconnectNetwork"]>(),
    stop: vi.fn<ArchVmController["stop"]>().mockResolvedValue(undefined),
    run: vi.fn<ArchVmController["run"]>().mockResolvedValue(undefined),
    destroy: vi.fn<ArchVmController["destroy"]>().mockResolvedValue(undefined),
  };
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read Blob"));
    reader.readAsArrayBuffer(blob);
  });
}

function makeTestFile(bytes: Uint8Array, name: string): File {
  const buffer = bytes.slice().buffer;
  const file = new File([buffer], name, { type: "application/octet-stream" });
  Object.defineProperty(file, "arrayBuffer", {
    configurable: true,
    value: () => Promise.resolve(buffer.slice(0)),
  });
  return file;
}

function makeSnapshot(overrides: Partial<ArchSnapshotRecord> = {}): ArchSnapshotRecord {
  const payload = new Uint8Array([10, 20, 30, 40]).buffer;
  return {
    userId: PARTICIPANT_USER.id,
    imageVersion: MANIFEST.imageVersion,
    savedAt: "2026-12-29T09:00:00.000Z",
    compressed: false,
    byteLength: payload.byteLength,
    payload,
    ...overrides,
  };
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderArchPage(options: { strictMode?: boolean } = {}) {
  const tree = (
    <MemoryRouter initialEntries={["/arch"]}>
      <Routes>
        <Route path="/arch" element={<ArchVmPage />} />
        <Route path="/participant/dashboard" element={<div>Participant Dashboard</div>} />
        <Route path="/admin/dashboard" element={<div>Admin Dashboard</div>} />
      </Routes>
    </MemoryRouter>
  );
  return render(options.strictMode ? <StrictMode>{tree}</StrictMode> : tree);
}

describe("ArchVmPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    latestTerminalOnData = undefined;
    useToastStore.setState({ items: [] });
    useAuthStore.setState({
      currentUser: PARTICIPANT_USER,
      isAuthenticated: true,
    });
    mockResolveWispRelayUrl.mockReturnValue("wisp://localhost:3000/ws/arch-wisp/");
    mockFetchArchManifest.mockResolvedValue(MANIFEST);
    mockGetCurrentUser.mockResolvedValue(PARTICIPANT_USER);
    mockLoadSnapshot.mockResolvedValue(null);
    mockSaveSnapshot.mockResolvedValue(undefined);
    mockDeleteSnapshot.mockResolvedValue(undefined);
    mockCreateV86ArchController.mockImplementation(async (opts: { onEmulatorReady?: () => void }) => {
      const controller = makeController();
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows missing image message and back button on ArchManifestMissingError", async () => {
    const user = userEvent.setup();
    mockFetchArchManifest.mockRejectedValueOnce(new ArchManifestMissingError());

    renderArchPage();

    expect(
      await screen.findByText("Образ Arch Linux не установлен на сервере"),
    ).toBeInTheDocument();
    expect(mockCreateV86ArchController).not.toHaveBeenCalled();

    const backButton = screen.getByRole("button", { name: /вернуться на дашборд/i });
    await user.click(backButton);
    expect(await screen.findByText("Participant Dashboard")).toBeInTheDocument();
  });

  it("calls authApi.getCurrentUser and createV86ArchController immediately when no snapshot exists", async () => {
    renderArchPage();

    await waitFor(() => {
      expect(mockGetCurrentUser).toHaveBeenCalledTimes(1);
      expect(mockLoadSnapshot).toHaveBeenCalledWith(PARTICIPANT_USER.id);
      expect(mockCreateV86ArchController).toHaveBeenCalledTimes(1);
    });

    expect(mockCreateV86ArchController).toHaveBeenCalledWith(
      expect.objectContaining({
        manifest: MANIFEST,
        relayUrl: "wisp://localhost:3000/ws/arch-wisp/",
        initialState: undefined,
      }),
    );
    expect(await screen.findByText("Работает")).toBeInTheDocument();
  });

  it("shows resume overlay without starting emulator when matching snapshot exists", async () => {
    const user = userEvent.setup();
    const snapshot = makeSnapshot();
    mockLoadSnapshot.mockResolvedValueOnce(snapshot);

    renderArchPage();

    expect(
      await screen.findByRole("button", { name: "Продолжить сохранённую сессию" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Запустить чистый образ" }),
    ).toBeInTheDocument();
    expect(mockCreateV86ArchController).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Продолжить сохранённую сессию" }));

    await waitFor(() => {
      expect(mockCreateV86ArchController).toHaveBeenCalledTimes(1);
    });
    const callOptions = mockCreateV86ArchController.mock.calls[0][0] as {
      initialState?: ArrayBuffer;
    };
    expect(new Uint8Array(callOptions.initialState ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array(snapshot.payload),
    );
  });

  it("shows warning and download/clean buttons when saved snapshot has outdated imageVersion", async () => {
    const user = userEvent.setup();
    const outdatedSnapshot = makeSnapshot({ imageVersion: "2026.01.01-old" });
    mockLoadSnapshot.mockResolvedValueOnce(outdatedSnapshot);

    const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectUrlMock = vi.fn(() => "blob:mock-old-state");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderArchPage();

      expect(
        await screen.findByText(/верси.*образа/i),
      ).toBeInTheDocument();
      const downloadBtn = screen.getByRole("button", { name: "Скачать старый .archstate" });
      const cleanBtn = screen.getByRole("button", { name: "Запустить чистый образ" });
      expect(downloadBtn).toBeInTheDocument();
      expect(cleanBtn).toBeInTheDocument();
      expect(mockCreateV86ArchController).not.toHaveBeenCalled();

      const scheduledRevokes: Array<() => void> = [];
      const originalSetTimeout = window.setTimeout;
      const setTimeoutSpy = vi.spyOn(window, "setTimeout").mockImplementation(((
        handler: TimerHandler,
        timeout?: number,
        ...args: unknown[]
      ) => {
        if (timeout === 1000 && typeof handler === "function") {
          scheduledRevokes.push(() => handler(...args));
          return 0 as unknown as ReturnType<typeof window.setTimeout>;
        }
        return originalSetTimeout(handler, timeout, ...args);
      }) as typeof window.setTimeout);
      try {
        await user.click(downloadBtn);
      } finally {
        setTimeoutSpy.mockRestore();
      }
      expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      scheduledRevokes.forEach((fn) => fn());
      expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:mock-old-state");

      await user.click(cleanBtn);
      await waitFor(() => {
        expect(mockCreateV86ArchController).toHaveBeenCalledTimes(1);
      });
    } finally {
      if (originalCreateObjectUrl) {
        Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
      } else {
        delete (URL as { createObjectURL?: unknown }).createObjectURL;
      }
      if (originalRevokeObjectUrl) {
        Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrl);
      } else {
        delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
      }
      anchorClickSpy.mockRestore();
    }
  });

  it("saves snapshot with userId and shows quota error suggesting .archstate download", async () => {
    const user = userEvent.setup();
    const controller = makeController();
    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    renderArchPage();
    await screen.findByText("Работает");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(controller.saveState).toHaveBeenCalledTimes(1);
      expect(mockSaveSnapshot).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: PARTICIPANT_USER.id,
          imageVersion: MANIFEST.imageVersion,
        }),
      );
    });

    mockSaveSnapshot.mockRejectedValueOnce(new ArchStorageQuotaError());
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(
      await screen.findByText(/недостаточно места.*archstate/i),
    ).toBeInTheDocument();
    expect(
      useToastStore.getState().items.some(
        (item) => item.variant === "error" && /\.archstate/i.test(`${item.title} ${item.description ?? ""}`),
      ),
    ).toBe(true);
  });

  it("rejects mismatched imageVersion or corrupted .archstate without calling stop or restoreState", async () => {
    const controller = makeController();
    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    renderArchPage();
    await screen.findByText("Работает");

    const fileInput = document.querySelector('input[type="file"][accept=".archstate"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const mismatchedBlob = encodeArchStateFile(
      {
        version: 1,
        imageVersion: "different-version",
        savedAt: "2026-12-29T09:00:00.000Z",
        compressed: false,
      },
      new Uint8Array([1, 2, 3]),
    );
    const mismatchedBytes = new Uint8Array(await blobToArrayBuffer(mismatchedBlob));
    const mismatchedFile = makeTestFile(mismatchedBytes, "old.archstate");

    fireEvent.change(fileInput, { target: { files: [mismatchedFile] } });

    expect(
      await screen.findByText(/different-version/i),
    ).toBeInTheDocument();
    expect(controller.stop).not.toHaveBeenCalled();
    expect(controller.restoreState).not.toHaveBeenCalled();

    const corruptFile = makeTestFile(new Uint8Array([0, 1, 2, 3, 4]), "corrupt.archstate");
    fireEvent.change(fileInput, { target: { files: [corruptFile] } });

    expect(
      await screen.findByText(/ARCHVM01|поврежд|формат/i),
    ).toBeInTheDocument();
    expect(controller.stop).not.toHaveBeenCalled();
    expect(controller.restoreState).not.toHaveBeenCalled();
  });

  it("rejects oversized .archstate file before calling arrayBuffer, stop, or restoreState", async () => {
    const controller = makeController();
    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    renderArchPage();
    await screen.findByText("Работает");

    const fileInput = document.querySelector('input[type="file"][accept=".archstate"]') as HTMLInputElement;
    const arrayBufferSpy = vi.fn(() => Promise.resolve(new ArrayBuffer(0)));
    const oversizedFile = new File([new Uint8Array([1])], "huge.archstate", {
      type: "application/octet-stream",
    });
    Object.defineProperty(oversizedFile, "size", {
      configurable: true,
      value: MAX_ARCH_STATE_FILE_BYTES + 1,
    });
    Object.defineProperty(oversizedFile, "arrayBuffer", {
      configurable: true,
      value: arrayBufferSpy,
    });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    expect(
      await screen.findByText(/слишком большой/i),
    ).toBeInTheDocument();
    expect(arrayBufferSpy).not.toHaveBeenCalled();
    expect(controller.stop).not.toHaveBeenCalled();
    expect(controller.restoreState).not.toHaveBeenCalled();
  });

  it("aborts .archstate import cleanly without calling restoreState or run when unmounted during stop", async () => {
    let resolveStop!: () => void;
    const stopPromise = new Promise<void>((resolve) => {
      resolveStop = resolve;
    });
    const controller = makeController();
    controller.stop = vi.fn(() => stopPromise);

    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    const { unmount } = renderArchPage();
    await screen.findByText("Работает");

    const fileInput = document.querySelector('input[type="file"][accept=".archstate"]') as HTMLInputElement;
    const validBlob = encodeArchStateFile(
      {
        version: 1,
        imageVersion: MANIFEST.imageVersion,
        savedAt: "2026-12-29T09:00:00.000Z",
        compressed: false,
      },
      new Uint8Array([1, 2, 3, 4]),
    );
    const validBytes = new Uint8Array(await blobToArrayBuffer(validBlob));
    const validFile = makeTestFile(validBytes, "valid.archstate");

    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(controller.stop).toHaveBeenCalledTimes(1);
    });

    unmount();

    await act(async () => {
      resolveStop();
      await stopPromise;
    });

    expect(controller.restoreState).not.toHaveBeenCalled();
    expect(controller.run).not.toHaveBeenCalled();
  });

  it("deletes snapshot and restarts clean VM after reset modal confirmation", async () => {
    const user = userEvent.setup();
    const firstController = makeController();
    const secondController = makeController();
    mockCreateV86ArchController
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return firstController;
      })
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return secondController;
      });

    renderArchPage();
    await screen.findByText("Работает");

    await user.click(screen.getByRole("button", { name: "Сбросить" }));
    const confirmButton = await screen.findByRole("button", {
      name: /сбросить и перезапустить/i,
    });
    await user.click(confirmButton);

    await waitFor(() => {
      expect(mockDeleteSnapshot).toHaveBeenCalledWith(PARTICIPANT_USER.id);
      expect(firstController.destroy).toHaveBeenCalledTimes(1);
      expect(mockCreateV86ArchController).toHaveBeenCalledTimes(2);
    });
    const secondCallOpts = mockCreateV86ArchController.mock.calls[1][0] as {
      initialState?: ArrayBuffer;
    };
    expect(secondCallOpts.initialState).toBeUndefined();
  });

  it("calls authApi.getCurrentUser before controller.reconnectNetwork", async () => {
    const user = userEvent.setup();
    const callOrder: string[] = [];
    const controller = makeController();
    controller.reconnectNetwork = vi.fn(() => {
      callOrder.push("reconnectNetwork");
    });

    mockGetCurrentUser
      .mockResolvedValueOnce(PARTICIPANT_USER)
      .mockImplementationOnce(async () => {
        callOrder.push("getCurrentUser");
        return PARTICIPANT_USER;
      });

    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    renderArchPage();
    await screen.findByText("Работает");

    await user.click(screen.getByRole("button", { name: "Переподключить сеть" }));

    await waitFor(() => {
      expect(mockGetCurrentUser).toHaveBeenCalledTimes(2);
      expect(controller.reconnectNetwork).toHaveBeenCalledTimes(1);
    });
    expect(callOrder).toEqual(["getCurrentUser", "reconnectNetwork"]);
  });

  it("calls controller.destroy on unmount", async () => {
    const controller = makeController();
    mockCreateV86ArchController.mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
      setTimeout(() => opts.onEmulatorReady?.(), 0);
      return controller;
    });

    const { unmount } = renderArchPage();
    await screen.findByText("Работает");

    unmount();

    await waitFor(() => {
      expect(controller.destroy).toHaveBeenCalledTimes(1);
    });
  });

  it("warns on exit when terminal has unsaved input and navigates to admin dashboard for admin", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ currentUser: ADMIN_USER, isAuthenticated: true });
    mockGetCurrentUser.mockResolvedValueOnce(ADMIN_USER);

    renderArchPage();
    await screen.findByText("Работает");

    act(() => {
      latestTerminalOnData?.("ls\n");
    });

    const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(true);

    await user.click(screen.getByRole("button", { name: "Выйти" }));
    expect(await screen.findByText("Выйти без сохранения?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Выйти без сохранения" }));
    expect(await screen.findByText("Admin Dashboard")).toBeInTheDocument();
  });

  it("does not double-boot v86 in React 18 StrictMode when an earlier manifest fetch resolves late", async () => {
    const firstManifest = createDeferred<ArchVmManifest>();
    const secondManifest = createDeferred<ArchVmManifest>();
    mockFetchArchManifest
      .mockReturnValueOnce(firstManifest.promise)
      .mockReturnValueOnce(secondManifest.promise);

    renderArchPage({ strictMode: true });

    await waitFor(() => {
      expect(mockFetchArchManifest).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      firstManifest.resolve(MANIFEST);
      await firstManifest.promise;
    });

    expect(mockGetCurrentUser).not.toHaveBeenCalled();
    expect(mockCreateV86ArchController).not.toHaveBeenCalled();

    await act(async () => {
      secondManifest.resolve(MANIFEST);
      await secondManifest.promise;
    });

    expect(await screen.findByText("Работает")).toBeInTheDocument();
    expect(mockGetCurrentUser).toHaveBeenCalledTimes(1);
    expect(mockLoadSnapshot).toHaveBeenCalledTimes(1);
    expect(mockCreateV86ArchController).toHaveBeenCalledTimes(1);
  });

  it("ignores stale saveState completion after VM reset and blocks concurrent save/download via busy ref lock", async () => {
    const firstSave = createDeferred<ArrayBuffer>();
    let resolveSecondReady!: () => void;
    const firstController = makeController();
    firstController.saveState = vi.fn(() => firstSave.promise);
    const secondController = makeController();

    mockCreateV86ArchController
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return firstController;
      })
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        resolveSecondReady = () => opts.onEmulatorReady?.();
        return secondController;
      });

    renderArchPage();
    await screen.findByText("Работает");

    const saveBtn = screen.getByRole("button", { name: "Сохранить" });
    const downloadBtn = screen.getByRole("button", { name: "Скачать .archstate" });

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    const confirmReset = await screen.findByRole("button", {
      name: /сбросить и перезапустить/i,
    });

    act(() => {
      fireEvent.click(saveBtn);
      fireEvent.click(downloadBtn);
    });

    expect(firstController.saveState).toHaveBeenCalledTimes(1);

    fireEvent.click(confirmReset);
    await waitFor(() => {
      expect(mockCreateV86ArchController).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      firstSave.resolve(new Uint8Array([1, 2, 3, 4]).buffer);
      await firstSave.promise;
    });

    expect(mockSaveSnapshot).not.toHaveBeenCalled();
    expect(screen.getByText("Загрузка")).toBeInTheDocument();
    expect(
      useToastStore.getState().items.some((item) => /сохранен|ошибка сохранения/i.test(item.title)),
    ).toBe(false);

    act(() => {
      resolveSecondReady();
    });

    expect(await screen.findByText("Работает")).toBeInTheDocument();
    expect(saveBtn).toBeEnabled();
  });

  it("ignores stale download completion after VM reset without triggering download or flipping status", async () => {
    const firstSave = createDeferred<ArrayBuffer>();
    let resolveSecondReady!: () => void;
    const firstController = makeController();
    firstController.saveState = vi.fn(() => firstSave.promise);
    const secondController = makeController();

    mockCreateV86ArchController
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return firstController;
      })
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        resolveSecondReady = () => opts.onEmulatorReady?.();
        return secondController;
      });

    const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const createObjectUrlMock = vi.fn(() => "blob:mock-stale-download");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderArchPage();
      await screen.findByText("Работает");

      const downloadBtn = screen.getByRole("button", { name: "Скачать .archstate" });
      const saveBtn = screen.getByRole("button", { name: "Сохранить" });

      fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
      const confirmReset = await screen.findByRole("button", {
        name: /сбросить и перезапустить/i,
      });

      act(() => {
        fireEvent.click(downloadBtn);
        fireEvent.click(saveBtn);
      });

      expect(firstController.saveState).toHaveBeenCalledTimes(1);

      fireEvent.click(confirmReset);
      await waitFor(() => {
        expect(mockCreateV86ArchController).toHaveBeenCalledTimes(2);
      });

      await act(async () => {
        firstSave.resolve(new Uint8Array([1, 2, 3, 4]).buffer);
        await firstSave.promise;
      });

      expect(createObjectUrlMock).not.toHaveBeenCalled();
      expect(anchorClickSpy).not.toHaveBeenCalled();
      expect(screen.getByText("Загрузка")).toBeInTheDocument();
      expect(
        useToastStore
          .getState()
          .items.some((item) => /скачан|ошибка скачивания/i.test(item.title)),
      ).toBe(false);

      act(() => {
        resolveSecondReady();
      });

      expect(await screen.findByText("Работает")).toBeInTheDocument();
      expect(downloadBtn).toBeEnabled();
    } finally {
      if (originalCreateObjectUrl) {
        Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
      } else {
        delete (URL as { createObjectURL?: unknown }).createObjectURL;
      }
      anchorClickSpy.mockRestore();
    }
  });

  it("invokes the latest download handler via ref from ArchStorageQuotaError toast action", async () => {
    let resolveSecondReady!: () => void;
    const firstController = makeController();
    const secondController = makeController();
    mockSaveSnapshot.mockRejectedValueOnce(new ArchStorageQuotaError());

    mockCreateV86ArchController
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return firstController;
      })
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        resolveSecondReady = () => opts.onEmulatorReady?.();
        return secondController;
      });

    const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectUrlMock = vi.fn(() => "blob:mock-quota-download");
    const revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderArchPage();
      await screen.findByText("Работает");

      fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
      expect(await screen.findByText(/недостаточно места.*archstate/i)).toBeInTheDocument();

      const quotaToast = useToastStore
        .getState()
        .items.find((item) => item.actionLabel === "Скачать .archstate");
      expect(quotaToast?.onClick).toBeTypeOf("function");

      fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
      fireEvent.click(await screen.findByRole("button", { name: /сбросить и перезапустить/i }));
      await waitFor(() => {
        expect(mockCreateV86ArchController).toHaveBeenCalledTimes(2);
      });

      // While the reset VM is still loading, calling the toast action must use the
      // latest handler (which sees vmStatus === "loading") instead of a stale closure.
      await act(async () => {
        quotaToast?.onClick?.();
      });
      expect(secondController.saveState).not.toHaveBeenCalled();

      act(() => {
        resolveSecondReady();
      });
      expect(await screen.findByText("Работает")).toBeInTheDocument();

      await act(async () => {
        quotaToast?.onClick?.();
      });
      await waitFor(() => {
        expect(secondController.saveState).toHaveBeenCalledTimes(1);
        expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
      });
    } finally {
      if (originalCreateObjectUrl) {
        Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
      } else {
        delete (URL as { createObjectURL?: unknown }).createObjectURL;
      }
      if (originalRevokeObjectUrl) {
        Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrl);
      } else {
        delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
      }
      anchorClickSpy.mockRestore();
    }
  });

  it("releases busy lock when .archstate import is interrupted by VM reset during stop", async () => {
    const stopDeferred = createDeferred<void>();
    const firstController = makeController();
    firstController.stop = vi.fn(() => stopDeferred.promise);
    const secondController = makeController();

    mockCreateV86ArchController
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return firstController;
      })
      .mockImplementationOnce(async (opts: { onEmulatorReady?: () => void }) => {
        setTimeout(() => opts.onEmulatorReady?.(), 0);
        return secondController;
      });

    renderArchPage();
    await screen.findByText("Работает");

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    const confirmReset = await screen.findByRole("button", {
      name: /сбросить и перезапустить/i,
    });

    const fileInput = document.querySelector('input[type="file"][accept=".archstate"]') as HTMLInputElement;
    const validBlob = encodeArchStateFile(
      {
        version: 1,
        imageVersion: MANIFEST.imageVersion,
        savedAt: "2026-12-29T09:00:00.000Z",
        compressed: false,
      },
      new Uint8Array([1, 2, 3, 4]),
    );
    const validBytes = new Uint8Array(await blobToArrayBuffer(validBlob));
    const validFile = makeTestFile(validBytes, "valid.archstate");

    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(firstController.stop).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(confirmReset);
    await waitFor(() => {
      expect(mockCreateV86ArchController).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText("Работает")).toBeInTheDocument();

    await act(async () => {
      stopDeferred.resolve();
      await stopDeferred.promise;
    });

    expect(firstController.restoreState).not.toHaveBeenCalled();
    expect(firstController.run).not.toHaveBeenCalled();

    const saveBtn = screen.getByRole("button", { name: "Сохранить" });
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(secondController.saveState).toHaveBeenCalledTimes(1);
    });
  });
});
