import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(scriptsDir, "..");
const v86BuildDir = path.join(frontendRoot, "node_modules", "v86", "build");
const outputDir = path.join(frontendRoot, "public", "arch-vm-runtime");

const REQUIRED_ASSETS = [
  {
    name: "v86.wasm",
    source: path.join(v86BuildDir, "v86.wasm"),
  },
];

// v86 derives the non-SIMD fallback path by replacing "v86.wasm" with "v86-fallback.wasm".
const OPTIONAL_ASSETS = [
  {
    name: "v86-fallback.wasm",
    source: path.join(v86BuildDir, "v86-fallback.wasm"),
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

for (const asset of OPTIONAL_ASSETS) {
  if (existsSync(asset.source)) {
    copyFileSync(asset.source, path.join(outputDir, asset.name));
  }
}
