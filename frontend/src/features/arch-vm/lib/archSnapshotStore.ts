import type { ArchSnapshotRecord } from "../model/archVmTypes";

export const ARCH_VM_DB_NAME = "ctf-arch-vm";
export const ARCH_VM_STORE_NAME = "snapshots";
export const ARCH_VM_DB_VERSION = 1;

const QUOTA_EXCEEDED_MESSAGE =
  "Недостаточно места в хранилище браузера. Скачайте файл .archstate, чтобы не потерять прогресс.";

/**
 * Error thrown when browser IndexedDB storage quota is exceeded while saving a VM snapshot.
 */
export class ArchStorageQuotaError extends Error {
  constructor(message = QUOTA_EXCEEDED_MESSAGE) {
    super(message);
    this.name = "ArchStorageQuotaError";
  }
}

export interface ArchSnapshotStore {
  loadSnapshot(userId: string): Promise<ArchSnapshotRecord | null>;
  saveSnapshot(record: ArchSnapshotRecord): Promise<void>;
  deleteSnapshot(userId: string): Promise<void>;
}

function isQuotaExceededError(err: unknown): boolean {
  return (
    err instanceof Error && err.name === "QuotaExceededError"
  ) || (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name?: unknown }).name === "QuotaExceededError"
  );
}

function toStoreError(err: unknown, fallbackMessage: string): Error {
  if (isQuotaExceededError(err)) {
    return new ArchStorageQuotaError();
  }
  if (err instanceof Error) {
    return err;
  }
  return new Error(fallbackMessage);
}

function openArchDatabase(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = idb.open(ARCH_VM_DB_NAME, ARCH_VM_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ARCH_VM_STORE_NAME)) {
        db.createObjectStore(ARCH_VM_STORE_NAME, { keyPath: "userId" });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(toStoreError(request.error, "Не удалось открыть IndexedDB для снапшотов."));
    };
  });
}

async function runTransaction<T>(
  idb: IDBFactory | undefined,
  mode: IDBTransactionMode,
  execute: (store: IDBObjectStore) => IDBRequest<T>,
  fallbackError: string,
): Promise<T> {
  if (!idb) {
    throw new Error("IndexedDB недоступна в текущем окружении браузера.");
  }

  const db = await openArchDatabase(idb);

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let resultValue: T | undefined;
    let requestSucceeded = false;

    const finishReject = (err: unknown) => {
      if (settled) {
        return;
      }
      settled = true;
      db.close();
      reject(toStoreError(err, fallbackError));
    };

    const finishResolve = () => {
      if (settled) {
        return;
      }
      settled = true;
      db.close();
      resolve(resultValue as T);
    };

    let tx: IDBTransaction;
    try {
      tx = db.transaction(ARCH_VM_STORE_NAME, mode);
    } catch (err) {
      finishReject(err);
      return;
    }

    tx.oncomplete = () => {
      if (requestSucceeded || mode === "readwrite") {
        finishResolve();
      }
    };

    tx.onerror = () => {
      finishReject(tx.error);
    };

    tx.onabort = () => {
      finishReject(tx.error ?? new Error("Транзакция IndexedDB была прервана."));
    };

    let request: IDBRequest<T>;
    try {
      const store = tx.objectStore(ARCH_VM_STORE_NAME);
      request = execute(store);
    } catch (err) {
      finishReject(err);
      return;
    }

    request.onsuccess = () => {
      resultValue = request.result;
      requestSucceeded = true;
      if (mode === "readonly") {
        finishResolve();
      }
    };

    request.onerror = () => {
      finishReject(request.error ?? tx.error);
    };
  });
}

/**
 * Creates a user-scoped IndexedDB snapshot store isolated by `userId`.
 */
export function createArchSnapshotStore(
  idb: IDBFactory | undefined = typeof globalThis !== "undefined" ? globalThis.indexedDB : undefined,
): ArchSnapshotStore {
  return {
    async loadSnapshot(userId: string): Promise<ArchSnapshotRecord | null> {
      const record = await runTransaction<ArchSnapshotRecord | undefined>(
        idb,
        "readonly",
        (store) => store.get(userId),
        "Не удалось прочитать снапшот из IndexedDB.",
      );
      return record ?? null;
    },

    async saveSnapshot(record: ArchSnapshotRecord): Promise<void> {
      await runTransaction<IDBValidKey>(
        idb,
        "readwrite",
        (store) => store.put(record),
        "Не удалось сохранить снапшот в IndexedDB.",
      );
    },

    async deleteSnapshot(userId: string): Promise<void> {
      await runTransaction<undefined>(
        idb,
        "readwrite",
        (store) => store.delete(userId),
        "Не удалось удалить снапшот из IndexedDB.",
      );
    },
  };
}
