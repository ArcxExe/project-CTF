import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArchStateFileMeta } from "../model/archVmTypes";
import {
  ARCH_STATE_FORMAT_VERSION,
  ARCH_STATE_MAGIC,
  ArchStateFormatError,
  MAX_METADATA_BYTES,
  buildArchStateFilename,
  compressStateBytes,
  decodeArchStateFile,
  decompressStateBytes,
  encodeArchStateFile,
} from "./archStateCodec";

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

function buildRawArchStateBuffer(
  magic: string,
  declaredLength: number,
  metaBytes: Uint8Array,
  payload: Uint8Array = new Uint8Array(),
): ArrayBuffer {
  const magicBytes = new TextEncoder().encode(magic);
  const out = new Uint8Array(magicBytes.length + 4 + metaBytes.length + payload.length);
  out.set(magicBytes, 0);
  const view = new DataView(out.buffer);
  view.setUint32(magicBytes.length, declaredLength, false);
  out.set(metaBytes, magicBytes.length + 4);
  out.set(payload, magicBytes.length + 4 + metaBytes.length);
  return out.buffer;
}

describe("archStateCodec", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips metadata and payload byte-for-byte through encodeArchStateFile and decodeArchStateFile", async () => {
    const meta: ArchStateFileMeta = {
      version: 1,
      imageVersion: "2026.12.29-1",
      savedAt: "2026-12-29T10:00:00.000Z",
      compressed: true,
    };
    const payload = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);

    const blob = encodeArchStateFile(meta, payload);
    expect(blob.type).toBe("application/octet-stream");

    const buffer = await blobToArrayBuffer(blob);
    const decoded = decodeArchStateFile(buffer);

    expect(decoded.meta).toEqual(meta);
    expect(Array.from(decoded.payload)).toEqual(Array.from(payload));
  });

  it("writes 8-byte ASCII ARCHVM01 magic followed by uint32 BE metadata length", async () => {
    const meta: ArchStateFileMeta = {
      version: 1,
      imageVersion: "v1",
      savedAt: "2026-12-29T00:00:00.000Z",
      compressed: false,
    };
    const payload = new Uint8Array([42, 99]);

    const blob = encodeArchStateFile(meta, payload);
    const buffer = await blobToArrayBuffer(blob);
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    const magic = new TextDecoder("ascii").decode(bytes.slice(0, 8));
    expect(magic).toBe(ARCH_STATE_MAGIC);
    expect(ARCH_STATE_MAGIC).toBe("ARCHVM01");
    expect(ARCH_STATE_FORMAT_VERSION).toBe(1);

    const metaLength = view.getUint32(8, false);
    const expectedMetaBytes = new TextEncoder().encode(JSON.stringify(meta));
    expect(metaLength).toBe(expectedMetaBytes.byteLength);
    expect(bytes.byteLength).toBe(8 + 4 + metaLength + payload.byteLength);
  });

  it("throws ArchStateFormatError with Russian message for buffers shorter than 12 bytes", () => {
    expect(() => decodeArchStateFile(new ArrayBuffer(0))).toThrowError(ArchStateFormatError);
    expect(() => decodeArchStateFile(new ArrayBuffer(11))).toThrowError(ArchStateFormatError);

    try {
      decodeArchStateFile(new ArrayBuffer(11));
    } catch (error) {
      expect(error).toBeInstanceOf(ArchStateFormatError);
      expect((error as Error).message).toMatch(/[А-Яа-яЁё]/);
    }
  });

  it("throws ArchStateFormatError for invalid magic header", () => {
    const metaBytes = new TextEncoder().encode(
      JSON.stringify({
        version: 1,
        imageVersion: "v1",
        savedAt: "2026-12-29T10:00:00Z",
        compressed: false,
      }),
    );
    const buffer = buildRawArchStateBuffer("BADMAGIC", metaBytes.byteLength, metaBytes);

    expect(() => decodeArchStateFile(buffer)).toThrowError(ArchStateFormatError);
  });

  it("throws ArchStateFormatError when metadata length is 0 or exceeds MAX_METADATA_BYTES", () => {
    const zeroLenBuffer = buildRawArchStateBuffer(ARCH_STATE_MAGIC, 0, new Uint8Array());
    expect(() => decodeArchStateFile(zeroLenBuffer)).toThrowError(ArchStateFormatError);

    const oversizedBuffer = buildRawArchStateBuffer(
      ARCH_STATE_MAGIC,
      MAX_METADATA_BYTES + 1,
      new Uint8Array(64),
    );
    expect(() => decodeArchStateFile(oversizedBuffer)).toThrowError(ArchStateFormatError);
  });

  it("throws ArchStateFormatError for truncated metadata or invalid JSON", () => {
    const validMeta = new TextEncoder().encode(
      JSON.stringify({
        version: 1,
        imageVersion: "v1",
        savedAt: "2026-12-29T10:00:00Z",
        compressed: false,
      }),
    );
    const truncatedBuffer = buildRawArchStateBuffer(
      ARCH_STATE_MAGIC,
      validMeta.byteLength + 10,
      validMeta,
    );
    expect(() => decodeArchStateFile(truncatedBuffer)).toThrowError(ArchStateFormatError);

    const badJson = new TextEncoder().encode('{"version": 1, "imageVersion":');
    const badJsonBuffer = buildRawArchStateBuffer(ARCH_STATE_MAGIC, badJson.byteLength, badJson);
    expect(() => decodeArchStateFile(badJsonBuffer)).toThrowError(ArchStateFormatError);
  });

  it("throws ArchStateFormatError for unsupported version or empty imageVersion", () => {
    const badVersion = new TextEncoder().encode(
      JSON.stringify({
        version: 2,
        imageVersion: "v1",
        savedAt: "2026-12-29T10:00:00Z",
        compressed: false,
      }),
    );
    expect(() =>
      decodeArchStateFile(buildRawArchStateBuffer(ARCH_STATE_MAGIC, badVersion.byteLength, badVersion)),
    ).toThrowError(ArchStateFormatError);

    const emptyImageVersion = new TextEncoder().encode(
      JSON.stringify({
        version: 1,
        imageVersion: "   ",
        savedAt: "2026-12-29T10:00:00Z",
        compressed: false,
      }),
    );
    expect(() =>
      decodeArchStateFile(
        buildRawArchStateBuffer(ARCH_STATE_MAGIC, emptyImageVersion.byteLength, emptyImageVersion),
      ),
    ).toThrowError(ArchStateFormatError);
  });

  it("compresses and decompresses state bytes with gzip when CompressionStream/DecompressionStream exist", async () => {
    const source = new TextEncoder().encode("arch-linux-vm-snapshot-".repeat(64));

    const { bytes, compressed } = await compressStateBytes(source.buffer);
    expect(compressed).toBe(true);
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(bytes.byteLength).toBeLessThan(source.byteLength);

    const restored = await decompressStateBytes(bytes, true);
    expect(Array.from(new Uint8Array(restored))).toEqual(Array.from(source));
  });

  it("falls back transparently to uncompressed bytes when CompressionStream/DecompressionStream are unavailable", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    vi.stubGlobal("DecompressionStream", undefined);

    const source = new Uint8Array([10, 20, 30, 40, 50]);
    const { bytes, compressed } = await compressStateBytes(source.buffer);

    expect(compressed).toBe(false);
    expect(Array.from(bytes)).toEqual(Array.from(source));

    const restored = await decompressStateBytes(bytes, false);
    expect(Array.from(new Uint8Array(restored))).toEqual(Array.from(source));
  });

  it("throws ArchStateFormatError if compressed=true but DecompressionStream is unavailable", async () => {
    vi.stubGlobal("DecompressionStream", undefined);

    await expect(decompressStateBytes(new Uint8Array([1, 2, 3]), true)).rejects.toThrowError(
      ArchStateFormatError,
    );
  });

  it("throws ArchStateFormatError with Russian message when decompressed output exceeds maxBytes", async () => {
    const source = new TextEncoder().encode("arch-linux-vm-snapshot-".repeat(64));
    const { bytes, compressed } = await compressStateBytes(source.buffer);
    expect(compressed).toBe(true);

    await expect(
      decompressStateBytes(bytes, true, { maxBytes: 128 }),
    ).rejects.toThrowError(ArchStateFormatError);

    try {
      await decompressStateBytes(bytes, true, { maxBytes: 128 });
    } catch (error) {
      expect(error).toBeInstanceOf(ArchStateFormatError);
      expect((error as Error).message).toMatch(/превышает допустимый размер/i);
    }
  });

  it("throws ArchStateFormatError when uncompressed payload exceeds maxBytes", async () => {
    const source = new Uint8Array(64);

    await expect(
      decompressStateBytes(source, false, { maxBytes: 32 }),
    ).rejects.toThrowError(ArchStateFormatError);
  });

  it("builds deterministic .archstate filename from Date", () => {
    expect(buildArchStateFilename(new Date("2026-12-29T10:00:00Z"))).toBe(
      "arch-ctf-2026-12-29.archstate",
    );
    expect(buildArchStateFilename()).toMatch(/^arch-ctf-\d{4}-\d{2}-\d{2}\.archstate$/);
  });
});
