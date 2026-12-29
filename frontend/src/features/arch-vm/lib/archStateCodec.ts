import type { ArchStateFileMeta } from "../model/archVmTypes";

export const ARCH_STATE_MAGIC = "ARCHVM01";
export const ARCH_STATE_FORMAT_VERSION = 1 as const;
export const MAX_METADATA_BYTES = 65536;
export const MAX_ARCH_STATE_FILE_BYTES = 1024 * 1024 * 1024;
export const MAX_DECOMPRESSED_STATE_BYTES = 2 * 1024 * 1024 * 1024;

const HEADER_BYTES = 12;

export class ArchStateFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchStateFormatError";
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function runByteStream(
  input: Uint8Array,
  transform: CompressionStream | DecompressionStream,
  maxBytes?: number,
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  const reader = transform.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  let exceeded = false;

  const writePromise = (async () => {
    try {
      await writer.write(toArrayBuffer(input));
      await writer.close();
    } catch (err) {
      if (!exceeded) {
        throw err;
      }
    }
  })();

  const readPromise = (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value && value.byteLength > 0) {
        totalLength += value.byteLength;
        if (maxBytes !== undefined && totalLength > maxBytes) {
          exceeded = true;
          await reader.cancel().catch(() => {});
          void writer.abort().catch(() => {});
          throw new ArchStateFormatError(
            "Распакованное состояние превышает допустимый размер.",
          );
        }
        chunks.push(value);
      }
    }
  })();

  await Promise.all([writePromise, readPromise]);

  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function compressStateBytes(
  raw: ArrayBuffer,
): Promise<{ bytes: Uint8Array; compressed: boolean }> {
  const input = new Uint8Array(raw);
  if (typeof CompressionStream === "undefined") {
    return {
      bytes: new Uint8Array(raw.slice(0)),
      compressed: false,
    };
  }

  const compressedBytes = await runByteStream(input, new CompressionStream("gzip"));
  return {
    bytes: compressedBytes,
    compressed: true,
  };
}

export async function decompressStateBytes(
  bytes: Uint8Array,
  compressed: boolean,
  options?: { maxBytes?: number },
): Promise<ArrayBuffer> {
  const maxBytes = options?.maxBytes ?? MAX_DECOMPRESSED_STATE_BYTES;

  if (!compressed) {
    if (bytes.byteLength > maxBytes) {
      throw new ArchStateFormatError(
        "Распакованное состояние превышает допустимый размер.",
      );
    }
    return toArrayBuffer(bytes);
  }

  if (typeof DecompressionStream === "undefined") {
    throw new ArchStateFormatError(
      "Браузер не поддерживает распаковку сжатого состояния (DecompressionStream недоступен).",
    );
  }

  try {
    const decompressed = await runByteStream(
      bytes,
      new DecompressionStream("gzip"),
      maxBytes,
    );
    return toArrayBuffer(decompressed);
  } catch (err) {
    if (err instanceof ArchStateFormatError) {
      throw err;
    }
    throw new ArchStateFormatError(
      "Не удалось распаковать сжатое состояние: повреждены данные gzip.",
    );
  }
}

export function encodeArchStateFile(meta: ArchStateFileMeta, payload: Uint8Array): Blob {
  const encoder = new TextEncoder();
  const magic = encoder.encode(ARCH_STATE_MAGIC);
  const metaBytes = encoder.encode(JSON.stringify(meta));

  if (metaBytes.byteLength === 0 || metaBytes.byteLength > MAX_METADATA_BYTES) {
    throw new ArchStateFormatError("Размер метаданных превышает допустимый предел для .archstate.");
  }

  const lenBuf = new ArrayBuffer(4);
  new DataView(lenBuf).setUint32(0, metaBytes.byteLength, false);

  return new Blob([magic, lenBuf, metaBytes, toArrayBuffer(payload)], {
    type: "application/octet-stream",
  });
}

function validateArchStateMeta(parsed: unknown): ArchStateFileMeta {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ArchStateFormatError("Метаданные файла состояния должны быть JSON-объектом.");
  }

  const record = parsed as Record<string, unknown>;
  if (record.version !== ARCH_STATE_FORMAT_VERSION) {
    throw new ArchStateFormatError("Неподдерживаемая версия формата файла состояния.");
  }
  if (typeof record.imageVersion !== "string" || record.imageVersion.trim().length === 0) {
    throw new ArchStateFormatError("В метаданных отсутствует версия образа (imageVersion).");
  }
  if (typeof record.savedAt !== "string" || record.savedAt.trim().length === 0) {
    throw new ArchStateFormatError("В метаданных отсутствует дата сохранения (savedAt).");
  }
  if (typeof record.compressed !== "boolean") {
    throw new ArchStateFormatError("В метаданных указан некорректный флаг сжатия (compressed).");
  }

  return {
    version: ARCH_STATE_FORMAT_VERSION,
    imageVersion: record.imageVersion,
    savedAt: record.savedAt,
    compressed: record.compressed,
  };
}

export function decodeArchStateFile(
  buffer: ArrayBuffer,
): { meta: ArchStateFileMeta; payload: Uint8Array } {
  if (buffer.byteLength < HEADER_BYTES) {
    throw new ArchStateFormatError(
      "Файл состояния повреждён: размер меньше минимального заголовка (12 байт).",
    );
  }

  const magic = new TextDecoder("latin1").decode(new Uint8Array(buffer, 0, 8));
  if (magic !== ARCH_STATE_MAGIC) {
    throw new ArchStateFormatError("Неверный формат файла: отсутствует сигнатура ARCHVM01.");
  }

  const view = new DataView(buffer);
  const metaLength = view.getUint32(8, false);
  if (metaLength === 0 || metaLength > MAX_METADATA_BYTES) {
    throw new ArchStateFormatError("Некорректная длина метаданных в файле состояния.");
  }

  if (buffer.byteLength < HEADER_BYTES + metaLength) {
    throw new ArchStateFormatError("Файл состояния обрезан: не хватает байт для метаданных.");
  }

  const metaSlice = new Uint8Array(buffer, HEADER_BYTES, metaLength);
  let metaJson: string;
  try {
    metaJson = new TextDecoder("utf-8", { fatal: true }).decode(metaSlice);
  } catch {
    throw new ArchStateFormatError("Метаданные файла состояния содержат некорректный UTF-8.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(metaJson);
  } catch {
    throw new ArchStateFormatError("Метаданные файла состояния повреждены (некорректный JSON).");
  }

  const meta = validateArchStateMeta(parsed);
  const payload = new Uint8Array(buffer, HEADER_BYTES + metaLength);

  return { meta, payload };
}

export function buildArchStateFilename(date: Date = new Date()): string {
  const isoDate = date.toISOString().slice(0, 10);
  return `arch-ctf-${isoDate}.archstate`;
}
