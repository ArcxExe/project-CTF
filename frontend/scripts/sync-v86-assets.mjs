import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(scriptsDir, "..");
const v86Dir = path.join(frontendRoot, "node_modules", "v86");
const outputDir = path.join(frontendRoot, "public", "arch-vm-runtime");

const REQUIRED_ASSETS = [
  {
    name: "v86.wasm",
    source: path.join(v86Dir, "build", "v86.wasm"),
  },
];

// Note: v86 npm packages omit bios/*.bin; copy them when present and warn if missing.
const BIOS_ASSETS = [
  {
    name: "seabios.bin",
    source: path.join(v86Dir, "bios", "seabios.bin"),
  },
  {
    name: "vgabios.bin",
    source: path.join(v86Dir, "bios", "vgabios.bin"),
  },
];

mkdirSync(outputDir, { recursive: true });

for (const asset of REQUIRED_ASSETS) {
  if (!existsSync(asset.source)) {
    throw new Error(
      `[sync-v86-assets] Required v86 asset not found: ${asset.source}`,
    );
  }
  copyFileSync(asset.source, path.join(outputDir, asset.name));
}

const missingBios = [];
for (const asset of BIOS_ASSETS) {
  const destination = path.join(outputDir, asset.name);
  if (existsSync(asset.source)) {
    copyFileSync(asset.source, destination);
  } else if (!existsSync(destination)) {
    missingBios.push(asset.name);
  }
}

if (missingBios.length > 0) {
  console.warn(
    `[sync-v86-assets] Missing BIOS ROM(s) not bundled in npm package "v86": ${missingBios.join(
      ", ",
    )}. Place them in frontend/public/arch-vm-runtime/ (from copy/v86 bios/) before running the Arch VM.`,
  );
}
