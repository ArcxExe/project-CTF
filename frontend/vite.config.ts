import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const ARCH_VM_VENDOR_PATTERNS = ["/v86/", "/@xterm/"];

const MARKDOWN_VENDOR_PATTERNS = [
  "/react-markdown/",
  "/remark-",
  "/rehype-",
  "/lowlight/",
  "/highlight.js/",
  "/micromark",
  "/mdast-",
  "/hast-",
  "/unist-",
  "/vfile",
  "/property-information/",
  "/space-separated-tokens/",
  "/comma-separated-tokens/",
  "/decode-named-character-reference/",
  "/character-entities",
  "/ccount/",
  "/escape-string-regexp/",
  "/markdown-table/",
  "/trim-lines/",
  "/zwitch/",
  "/longest-streak/",
  "/devlop/",
  "/bail/",
  "/is-plain-obj/",
  "/trough/",
  "/unified/",
  "/estree-util-",
];

const UI_VENDOR_PATTERNS = ["/@radix-ui/", "/lucide-react/"];

const REACT_VENDOR_PATTERNS = [
  "/react/",
  "/react-dom/",
  "/react-router/",
  "/react-router-dom/",
  "/@remix-run/router/",
  "/scheduler/",
  "/zustand/",
];

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/actuator": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
      "/ws/arch-wisp": {
        target: "http://127.0.0.1:8085",
        ws: true,
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(/^\/ws\/arch-wisp/, "/wisp"),
      },
      "/arch-wisp/dns-query": {
        target: "http://127.0.0.1:8085",
        changeOrigin: true,
        rewrite: () => "/dns-query",
      },
      "/arch-vm": {
        target: process.env.ARCH_VM_ASSETS_ORIGIN || "http://127.0.0.1:8086",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (
            normalized.includes("vite/preload-helper") ||
            normalized.includes("commonjsHelpers")
          ) {
            return "react-vendor";
          }
          if (!normalized.includes("node_modules")) {
            return undefined;
          }
          if (ARCH_VM_VENDOR_PATTERNS.some((pattern) => normalized.includes(pattern))) {
            return "arch-vm-vendor";
          }
          if (MARKDOWN_VENDOR_PATTERNS.some((pattern) => normalized.includes(pattern))) {
            return "markdown-vendor";
          }
          if (UI_VENDOR_PATTERNS.some((pattern) => normalized.includes(pattern))) {
            return "ui-vendor";
          }
          if (REACT_VENDOR_PATTERNS.some((pattern) => normalized.includes(pattern))) {
            return "react-vendor";
          }
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "./src"),
    },
  },
});
