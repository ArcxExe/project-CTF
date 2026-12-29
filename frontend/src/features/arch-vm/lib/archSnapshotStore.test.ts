import { describe, expect, it } from "vitest";
import type { ArchSnapshotRecord } from "../model/archVmTypes";
import {
  ARCH_VM_DB_NAME,
  ARCH_VM_DB_VERSION,
  ARCH_VM_STORE_NAME,
  ArchStorageQuotaError,
  createArchSnapshotStore,
} from "./archSnapshotStore";

interface MockIdbOptions {
  quotaExceededOnRequest?: boolean;
  quotaExceededOnTransaction?: boolean;
}

function createMockIdbFactory(options: MockIdbOptions = {}): {
  factory: IDBFactory;
  createdStores: Array<{ name: string; options?: IDBObjectStoreParameters }>;
} {
  const databases = new Map<
    string,
    {
      version: number;
      stores: Map<string, { keyPath: string; records: Map<string, unknown> }>;
    }
  >();
  const createdStores: Array<{ name: string; options?: IDBObjectStoreParameters }> = [];

  const factory = {
    open(name: string, version = 1): IDBOpenDBRequest {
      const request = {
        result: null as unknown as IDBDatabase,
        error: null as DOMException | null,
        onsuccess: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
        onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => void) | null,
      };

      queueMicrotask(() => {
        let dbState = databases.get(name);
        const oldVersion = dbState?.version ?? 0;
        if (!dbState) {
          dbState = { version: 0, stores: new Map() };
          databases.set(name, dbState);
        }

        const db = {
          name,
          version,
          objectStoreNames: {
            contains(storeName: string): boolean {
              return dbState!.stores.has(storeName);
            },
          } as DOMStringList,
          createObjectStore(
            storeName: string,
            storeOptions?: IDBObjectStoreParameters,
          ): IDBObjectStore {
            const keyPath = typeof storeOptions?.keyPath === "string" ? storeOptions.keyPath : "userId";
            createdStores.push({ name: storeName, options: storeOptions });
            dbState!.stores.set(storeName, { keyPath, records: new Map() });
            return {} as IDBObjectStore;
          },
          transaction(storeName: string, _mode?: IDBTransactionMode): IDBTransaction {
            const storeData = dbState!.stores.get(storeName);
            if (!storeData) {
              throw new DOMException(`Store ${storeName} not found`, "NotFoundError");
            }

            const tx = {
              error: null as DOMException | null,
              oncomplete: null as ((ev: Event) => void) | null,
              onerror: null as ((ev: Event) => void) | null,
              onabort: null as ((ev: Event) => void) | null,
              objectStore(_name: string): IDBObjectStore {
                return {
                  get(key: IDBValidKey): IDBRequest {
                    const req = {
                      result: undefined as unknown,
                      error: null as DOMException | null,
                      onsuccess: null as ((ev: Event) => void) | null,
                      onerror: null as ((ev: Event) => void) | null,
                    };
                    queueMicrotask(() => {
                      req.result = storeData.records.get(String(key));
                      req.onsuccess?.({ target: req } as unknown as Event);
                      tx.oncomplete?.({ target: tx } as unknown as Event);
                    });
                    return req as unknown as IDBRequest;
                  },
                  put(value: Record<string, unknown>): IDBRequest {
                    const req = {
                      result: undefined as unknown,
                      error: null as DOMException | null,
                      onsuccess: null as ((ev: Event) => void) | null,
                      onerror: null as ((ev: Event) => void) | null,
                    };
                    queueMicrotask(() => {
                      if (options.quotaExceededOnRequest) {
                        const err = new DOMException("Quota exceeded", "QuotaExceededError");
                        req.error = err;
                        tx.error = err;
                        req.onerror?.({ target: req } as unknown as Event);
                        tx.onerror?.({ target: tx } as unknown as Event);
                        return;
                      }

                      if (options.quotaExceededOnTransaction) {
                        const err = new DOMException("Transaction quota exceeded", "QuotaExceededError");
                        tx.error = err;
                        req.onsuccess?.({ target: req } as unknown as Event);
                        tx.onerror?.({ target: tx } as unknown as Event);
                        return;
                      }

                      const key = String(value[storeData.keyPath]);
                      storeData.records.set(key, value);
                      req.result = key;
                      req.onsuccess?.({ target: req } as unknown as Event);
                      tx.oncomplete?.({ target: tx } as unknown as Event);
                    });
                    return req as unknown as IDBRequest;
                  },
                  delete(key: IDBValidKey): IDBRequest {
                    const req = {
                      result: undefined as unknown,
                      error: null as DOMException | null,
                      onsuccess: null as ((ev: Event) => void) | null,
                      onerror: null as ((ev: Event) => void) | null,
                    };
                    queueMicrotask(() => {
                      storeData.records.delete(String(key));
                      req.onsuccess?.({ target: req } as unknown as Event);
                      tx.oncomplete?.({ target: tx } as unknown as Event);
                    });
                    return req as unknown as IDBRequest;
                  },
                } as unknown as IDBObjectStore;
              },
            };

            return tx as unknown as IDBTransaction;
          },
          close(): void {
            // no-op for mock
          },
        } as unknown as IDBDatabase;

        request.result = db;

        if (oldVersion < version) {
          dbState.version = version;
          request.onupgradeneeded?.({
            target: request,
            oldVersion,
            newVersion: version,
          } as unknown as IDBVersionChangeEvent);
        }

        request.onsuccess?.({ target: request } as unknown as Event);
      });

      return request as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return { factory, createdStores };
}

function makeSnapshot(userId: string, bytes: number[]): ArchSnapshotRecord {
  const payload = new Uint8Array(bytes).buffer;
  return {
    userId,
    imageVersion: "2026.12.01",
    savedAt: "2026-12-29T08:00:00.000Z",
    compressed: true,
    byteLength: payload.byteLength,
    payload,
  };
}

describe("archSnapshotStore", () => {
  it("exports expected IndexedDB constants", () => {
    expect(ARCH_VM_DB_NAME).toBe("ctf-arch-vm");
    expect(ARCH_VM_STORE_NAME).toBe("snapshots");
    expect(ARCH_VM_DB_VERSION).toBe(1);
  });

  it("saves and loads a snapshot for user-1 and creates store with keyPath userId", async () => {
    const { factory, createdStores } = createMockIdbFactory();
    const store = createArchSnapshotStore(factory);
    const record = makeSnapshot("user-1", [1, 2, 3, 4]);

    await store.saveSnapshot(record);
    const loaded = await store.loadSnapshot("user-1");

    expect(createdStores).toEqual([
      { name: ARCH_VM_STORE_NAME, options: { keyPath: "userId" } },
    ]);
    expect(loaded).not.toBeNull();
    expect(loaded?.userId).toBe("user-1");
    expect(loaded?.imageVersion).toBe("2026.12.01");
    expect(loaded?.byteLength).toBe(4);
    expect(Array.from(new Uint8Array(loaded!.payload))).toEqual([1, 2, 3, 4]);
  });

  it("isolates snapshots by userId and deleteSnapshot only removes target user", async () => {
    const { factory } = createMockIdbFactory();
    const store = createArchSnapshotStore(factory);

    await store.saveSnapshot(makeSnapshot("user-1", [10, 20]));
    expect(await store.loadSnapshot("user-2")).toBeNull();

    await store.saveSnapshot(makeSnapshot("user-2", [30, 40]));
    await store.deleteSnapshot("user-1");

    expect(await store.loadSnapshot("user-1")).toBeNull();
    const user2Loaded = await store.loadSnapshot("user-2");
    expect(user2Loaded).not.toBeNull();
    expect(Array.from(new Uint8Array(user2Loaded!.payload))).toEqual([30, 40]);
  });

  it("returns null when snapshot does not exist", async () => {
    const { factory } = createMockIdbFactory();
    const store = createArchSnapshotStore(factory);

    const loaded = await store.loadSnapshot("missing-user");
    expect(loaded).toBeNull();
  });

  it("rejects saveSnapshot with ArchStorageQuotaError on request QuotaExceededError", async () => {
    const { factory } = createMockIdbFactory({ quotaExceededOnRequest: true });
    const store = createArchSnapshotStore(factory);

    const promise = store.saveSnapshot(makeSnapshot("user-1", [1, 2, 3]));
    await expect(promise).rejects.toBeInstanceOf(ArchStorageQuotaError);
    await expect(promise).rejects.toThrow(
      "Недостаточно места в хранилище браузера. Скачайте файл .archstate, чтобы не потерять прогресс.",
    );
  });

  it("rejects saveSnapshot with ArchStorageQuotaError on transaction QuotaExceededError", async () => {
    const { factory } = createMockIdbFactory({ quotaExceededOnTransaction: true });
    const store = createArchSnapshotStore(factory);

    const promise = store.saveSnapshot(makeSnapshot("user-1", [1, 2, 3]));
    await expect(promise).rejects.toBeInstanceOf(ArchStorageQuotaError);
    await expect(promise).rejects.toThrow(
      "Недостаточно места в хранилище браузера. Скачайте файл .archstate, чтобы не потерять прогресс.",
    );
  });
});
