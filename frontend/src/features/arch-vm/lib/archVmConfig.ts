import type { ArchVmManifest } from "../model/archVmTypes";

export const ARCH_MANIFEST_URL = "/arch-vm/manifest.json";
export const ARCH_WISP_PATH = "/ws/arch-wisp/";

const REQUIRED_STRING_FIELDS = [
  "imageVersion",
  "builtAt",
  "kernelUrl",
  "initrdUrl",
  "diskUrl",
  "cmdline",
] as const;

const REQUIRED_POSITIVE_NUMBER_FIELDS = [
  "diskSizeBytes",
  "memorySizeMb",
] as const;

const OPTIONAL_STRING_FIELDS = ["biosUrl", "vgaBiosUrl"] as const;

export class ArchManifestMissingError extends Error {
  constructor(message = "Arch VM manifest is not available (HTTP 404).") {
    super(message);
    this.name = "ArchManifestMissingError";
  }
}

export function resolveWispRelayUrl(
  loc: Pick<Location, "protocol" | "host"> = window.location,
): string {
  const scheme = loc.protocol === "https:" ? "wisps:" : "wisp:";
  return `${scheme}//${loc.host}${ARCH_WISP_PATH}`;
}

function validateManifest(payload: unknown): ArchVmManifest {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new Error("Invalid Arch VM manifest: expected a JSON object.");
  }

  const record = payload as Record<string, unknown>;

  for (const field of REQUIRED_STRING_FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new Error(
        `Invalid Arch VM manifest: field "${field}" must be a non-empty string.`,
      );
    }
  }

  for (const field of REQUIRED_POSITIVE_NUMBER_FIELDS) {
    const value = record[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error(
        `Invalid Arch VM manifest: field "${field}" must be a positive number.`,
      );
    }
  }

  for (const field of OPTIONAL_STRING_FIELDS) {
    const value = record[field];
    if (value !== undefined && (typeof value !== "string" || value.trim().length === 0)) {
      throw new Error(
        `Invalid Arch VM manifest: optional field "${field}" must be a non-empty string.`,
      );
    }
  }

  const manifest: ArchVmManifest = {
    imageVersion: record.imageVersion as string,
    builtAt: record.builtAt as string,
    diskSizeBytes: record.diskSizeBytes as number,
    memorySizeMb: record.memorySizeMb as number,
    kernelUrl: record.kernelUrl as string,
    initrdUrl: record.initrdUrl as string,
    diskUrl: record.diskUrl as string,
    cmdline: record.cmdline as string,
  };

  if (record.biosUrl !== undefined) {
    manifest.biosUrl = record.biosUrl as string;
  }
  if (record.vgaBiosUrl !== undefined) {
    manifest.vgaBiosUrl = record.vgaBiosUrl as string;
  }

  return manifest;
}

export async function fetchArchManifest(
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<ArchVmManifest> {
  const response = await fetchFn(ARCH_MANIFEST_URL, { cache: "no-store" });

  if (response.status === 404) {
    throw new ArchManifestMissingError();
  }

  if (!response.ok) {
    throw new Error(
      `Failed to load Arch VM manifest: HTTP ${response.status} ${response.statusText}`.trim(),
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid Arch VM manifest JSON: ${detail}`);
  }

  return validateManifest(payload);
}
