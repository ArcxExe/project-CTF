import { describe, expect, it, vi } from "vitest";
import type { ArchVmManifest } from "../model/archVmTypes";
import {
  ArchManifestMissingError,
  fetchArchManifest,
  resolveWispRelayUrl,
} from "./archVmConfig";

const VALID_MANIFEST: ArchVmManifest = {
  imageVersion: "2026.12.29-1",
  builtAt: "2026-12-29T08:00:00Z",
  diskSizeBytes: 536_870_912,
  memorySizeMb: 256,
  kernelUrl: "/arch-vm/vmlinuz",
  initrdUrl: "/arch-vm/initramfs.img",
  diskUrl: "/arch-vm/arch.img",
  cmdline: "console=ttyS0 root=/dev/sda rw",
};

function makeResponse(
  body: string,
  init: { status: number; statusText?: string } = { status: 200, statusText: "OK" },
): Response {
  return new Response(body, {
    status: init.status,
    statusText: init.statusText,
    headers: { "Content-Type": "application/json" },
  });
}

describe("resolveWispRelayUrl", () => {
  it("uses wisps:// for https pages", () => {
    expect(
      resolveWispRelayUrl({ protocol: "https:", host: "ctf.example.com" }),
    ).toBe("wisps://ctf.example.com/ws/arch-wisp/");
  });

  it("uses wisp:// for http pages", () => {
    expect(
      resolveWispRelayUrl({ protocol: "http:", host: "127.0.0.1:3000" }),
    ).toBe("wisp://127.0.0.1:3000/ws/arch-wisp/");
  });
});

describe("fetchArchManifest", () => {
  it("requests /arch-vm/manifest.json with no-store cache and returns validated manifest", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse(JSON.stringify(VALID_MANIFEST)));

    const result = await fetchArchManifest(fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/arch-vm/manifest.json", {
      cache: "no-store",
    });
    expect(result).toEqual(VALID_MANIFEST);
  });

  it("throws ArchManifestMissingError on HTTP 404", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse("Not Found", { status: 404, statusText: "Not Found" }));

    await expect(fetchArchManifest(fetchMock)).rejects.toBeInstanceOf(
      ArchManifestMissingError,
    );
  });

  it("throws descriptive error on non-404 HTTP failure", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse("Boom", { status: 503, statusText: "Service Unavailable" }));

    await expect(fetchArchManifest(fetchMock)).rejects.toThrow(/503/);
  });

  it("throws descriptive error on invalid JSON", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse("{not-valid-json"));

    await expect(fetchArchManifest(fetchMock)).rejects.toThrow(/JSON/i);
  });

  it("throws descriptive error when manifest payload is not an object", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse(JSON.stringify(["bad"])));

    await expect(fetchArchManifest(fetchMock)).rejects.toThrow(/object/i);
  });

  it.each([
    "imageVersion",
    "builtAt",
    "diskSizeBytes",
    "memorySizeMb",
    "kernelUrl",
    "initrdUrl",
    "diskUrl",
    "cmdline",
  ] as const)("throws descriptive error when %s is missing", async (field) => {
    const partial: Record<string, unknown> = { ...VALID_MANIFEST };
    delete partial[field];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse(JSON.stringify(partial)));

    await expect(fetchArchManifest(fetchMock)).rejects.toThrow(
      new RegExp(field),
    );
  });

  it.each([
    ["diskSizeBytes", 0],
    ["diskSizeBytes", -10],
    ["memorySizeMb", 0],
    ["memorySizeMb", "256"],
    ["imageVersion", "   "],
  ] as const)("throws descriptive error when %s has invalid value %s", async (field, value) => {
    const invalid: Record<string, unknown> = { ...VALID_MANIFEST, [field]: value };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse(JSON.stringify(invalid)));

    await expect(fetchArchManifest(fetchMock)).rejects.toThrow(
      new RegExp(field),
    );
  });

  it("preserves optional valid biosUrl and vgaBiosUrl when present", async () => {
    const manifestWithBios: ArchVmManifest = {
      ...VALID_MANIFEST,
      biosUrl: "/arch-vm/custom-seabios.bin",
      vgaBiosUrl: "/arch-vm/custom-vgabios.bin",
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeResponse(JSON.stringify(manifestWithBios)));

    await expect(fetchArchManifest(fetchMock)).resolves.toEqual(manifestWithBios);
  });

  it.each([
    ["biosUrl", ""],
    ["biosUrl", "   "],
    ["biosUrl", 123],
    ["biosUrl", null],
    ["vgaBiosUrl", ""],
    ["vgaBiosUrl", "   "],
    ["vgaBiosUrl", false],
    ["vgaBiosUrl", null],
  ] as const)(
    "throws descriptive error when optional %s has invalid value %s",
    async (field, value) => {
      const invalid: Record<string, unknown> = { ...VALID_MANIFEST, [field]: value };
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(makeResponse(JSON.stringify(invalid)));

      await expect(fetchArchManifest(fetchMock)).rejects.toThrow(
        new RegExp(field),
      );
    },
  );
});
