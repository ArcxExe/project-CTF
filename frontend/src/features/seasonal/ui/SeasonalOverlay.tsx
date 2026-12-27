import { useEffect, useRef, useState } from "react";
import type { SeasonalEffect } from "@/features/seasonal/lib/season";
import { useSeasonalStore } from "@/features/seasonal/model/seasonalStore";
import { useThemeStore, type Theme } from "@/features/theme/model/themeStore";

interface SnowPalette {
  rgb: string;
  baseAlpha: number;
}

interface AutumnPalette {
  colors: readonly string[];
  baseAlpha: number;
}

const SNOW_PALETTES: Record<Theme, SnowPalette> = {
  warm: { rgb: "235, 244, 255", baseAlpha: 0.44 },
  graphite: { rgb: "232, 243, 255", baseAlpha: 0.44 },
  dark: { rgb: "226, 240, 255", baseAlpha: 0.45 },
  light: { rgb: "100, 148, 212", baseAlpha: 0.42 },
};

interface PetalPalette {
  colors: readonly string[];
  baseAlpha: number;
}

const SAKURA_PALETTES: Record<Theme, PetalPalette> = {
  warm: {
    colors: ["249, 168, 212", "244, 114, 182", "253, 215, 228"],
    baseAlpha: 0.42,
  },
  graphite: {
    colors: ["249, 168, 212", "244, 143, 177", "252, 228, 236"],
    baseAlpha: 0.42,
  },
  dark: {
    colors: ["249, 168, 212", "244, 114, 182", "252, 231, 243"],
    baseAlpha: 0.42,
  },
  light: {
    colors: ["236, 72, 153", "219, 102, 153", "244, 114, 182"],
    baseAlpha: 0.38,
  },
};

const AUTUMN_PALETTES: Record<Theme, AutumnPalette> = {
  warm: {
    colors: ["217, 119, 6", "202, 138, 4", "194, 65, 12", "180, 83, 9"],
    baseAlpha: 0.46,
  },
  graphite: {
    colors: ["234, 128, 30", "212, 152, 26", "204, 78, 36", "178, 72, 68"],
    baseAlpha: 0.46,
  },
  dark: {
    colors: ["245, 158, 11", "217, 119, 6", "234, 88, 12", "190, 75, 65"],
    baseAlpha: 0.44,
  },
  light: {
    colors: ["194, 65, 12", "180, 83, 9", "161, 98, 7", "153, 52, 52"],
    baseAlpha: 0.48,
  },
};

const SEASON_CHECK_INTERVAL_MS = 60 * 60 * 1000;

interface SnowflakeParticle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alphaScale: number;
}

interface LeafParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftX: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  colorIdx: number;
  alphaScale: number;
}

function getFlakeCount(width: number): number {
  return Math.min(55, Math.max(24, Math.round(width / 28)));
}

function getLeafCount(width: number): number {
  return Math.min(28, Math.max(12, Math.round(width / 58)));
}

function getPetalCount(width: number): number {
  return Math.min(18, Math.max(8, Math.round(width / 85)));
}

function createFlake(width: number, height: number, randomY: boolean): SnowflakeParticle {
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -4,
    r: 1.1 + Math.random() * 1.7,
    speedY: 22 + Math.random() * 30,
    swayAmp: 8 + Math.random() * 14,
    swayFreq: 0.45 + Math.random() * 0.7,
    phase: Math.random() * Math.PI * 2,
    alphaScale: 0.4 + Math.random() * 0.6,
  };
}

function createLeaf(width: number, height: number, randomY: boolean, idx: number): LeafParticle {
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -12,
    size: 4.5 + Math.random() * 3.1,
    speedY: 18 + Math.random() * 18,
    driftX: -8 + Math.random() * 16,
    swayAmp: 18 + Math.random() * 18,
    swayFreq: 0.55 + Math.random() * 0.6,
    phase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.7),
    colorIdx: idx % 4,
    alphaScale: 0.55 + Math.random() * 0.45,
  };
}

function createPetal(width: number, height: number, randomY: boolean, idx: number): LeafParticle {
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -10,
    size: 3.8 + Math.random() * 2.2,
    speedY: 16 + Math.random() * 14,
    driftX: -6 + Math.random() * 20,
    swayAmp: 16 + Math.random() * 16,
    swayFreq: 0.5 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.6),
    colorIdx: idx % 3,
    alphaScale: 0.5 + Math.random() * 0.5,
  };
}

function drawPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.85);
  ctx.bezierCurveTo(size * 0.8, -size * 0.9, size * 0.9, size * 0.25, 0, size);
  ctx.bezierCurveTo(-size * 0.9, size * 0.25, -size * 0.8, -size * 0.9, 0, -size * 0.85);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.9, -size * 0.55, size * 0.85, size * 0.5, 0, size);
  ctx.bezierCurveTo(-size * 0.85, size * 0.5, -size * 0.9, -size * 0.55, 0, -size);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const SeasonalOverlay = () => {
  const { activeSeason, isEnabled, syncSeason } = useSeasonalStore();
  const theme = useThemeStore((state) => state.theme);
  const themeRef = useRef<Theme>(theme);
  const seasonRef = useRef<SeasonalEffect | null>(activeSeason);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  themeRef.current = theme;
  seasonRef.current = activeSeason;

  useEffect(() => {
    syncSeason();

    const handleSync = () => syncSeason();
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        syncSeason();
      }
    };

    window.addEventListener("focus", handleSync);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const intervalId = window.setInterval(handleSync, SEASON_CHECK_INTERVAL_MS);

    return () => {
      window.removeEventListener("focus", handleSync);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [syncSeason]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  const shouldRender = activeSeason !== null && isEnabled && !reducedMotion;

  useEffect(() => {
    if (!shouldRender || !activeSeason) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let flakes: SnowflakeParticle[] = [];
    let leaves: LeafParticle[] = [];
    let petals: LeafParticle[] = [];
    let rafId: number | null = null;
    let lastTime = performance.now();

    const syncParticles = () => {
      if (activeSeason === "winter") {
        const targetCount = getFlakeCount(width);
        if (flakes.length === 0) {
          flakes = Array.from({ length: targetCount }, () => createFlake(width, height, true));
        } else if (flakes.length < targetCount) {
          while (flakes.length < targetCount) {
            flakes.push(createFlake(width, height, true));
          }
        } else if (flakes.length > targetCount) {
          flakes.length = targetCount;
        }
      } else if (activeSeason === "spring") {
        const targetCount = getPetalCount(width);
        if (petals.length === 0) {
          petals = Array.from({ length: targetCount }, (_, i) =>
            createPetal(width, height, true, i),
          );
        } else if (petals.length < targetCount) {
          while (petals.length < targetCount) {
            petals.push(createPetal(width, height, true, petals.length));
          }
        } else if (petals.length > targetCount) {
          petals.length = targetCount;
        }
      } else {
        const targetCount = getLeafCount(width);
        if (leaves.length === 0) {
          leaves = Array.from({ length: targetCount }, (_, i) =>
            createLeaf(width, height, true, i),
          );
        } else if (leaves.length < targetCount) {
          while (leaves.length < targetCount) {
            leaves.push(createLeaf(width, height, true, leaves.length));
          }
        } else if (leaves.length > targetCount) {
          leaves.length = targetCount;
        }
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      syncParticles();
    };

    const drawFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      if (seasonRef.current === "winter") {
        const palette = SNOW_PALETTES[themeRef.current] ?? SNOW_PALETTES.light;
        for (const flake of flakes) {
          flake.y += flake.speedY * dt;
          flake.phase += flake.swayFreq * dt;

          if (flake.y > height + 6) {
            flake.y = -4;
            flake.x = Math.random() * width;
          }

          const px = flake.x + Math.sin(flake.phase) * flake.swayAmp;
          ctx.beginPath();
          ctx.arc(px, flake.y, flake.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${palette.rgb}, ${(palette.baseAlpha * flake.alphaScale).toFixed(3)})`;
          ctx.fill();
        }
      } else if (seasonRef.current === "spring") {
        const palette = SAKURA_PALETTES[themeRef.current] ?? SAKURA_PALETTES.light;
        for (const petal of petals) {
          petal.y += petal.speedY * dt;
          petal.x += petal.driftX * dt;
          petal.phase += petal.swayFreq * dt;
          petal.rot += petal.rotSpeed * dt;

          if (petal.y > height + 14) {
            petal.y = -10;
            petal.x = Math.random() * width;
          }
          if (petal.x < -16) petal.x = width + 14;
          if (petal.x > width + 16) petal.x = -14;

          const px = petal.x + Math.sin(petal.phase) * petal.swayAmp;
          const color = palette.colors[petal.colorIdx] ?? palette.colors[0];
          const alpha = (palette.baseAlpha * petal.alphaScale).toFixed(3);
          drawPetal(ctx, px, petal.y, petal.size, petal.rot, `rgba(${color}, ${alpha})`);
        }
      } else if (seasonRef.current === "autumn") {
        const palette = AUTUMN_PALETTES[themeRef.current] ?? AUTUMN_PALETTES.light;
        for (const leaf of leaves) {
          leaf.y += leaf.speedY * dt;
          leaf.x += leaf.driftX * dt;
          leaf.phase += leaf.swayFreq * dt;
          leaf.rot += leaf.rotSpeed * dt;

          if (leaf.y > height + 16) {
            leaf.y = -12;
            leaf.x = Math.random() * width;
          }
          if (leaf.x < -20) leaf.x = width + 18;
          if (leaf.x > width + 20) leaf.x = -18;

          const px = leaf.x + Math.sin(leaf.phase) * leaf.swayAmp;
          const color = palette.colors[leaf.colorIdx] ?? palette.colors[0];
          const alpha = (palette.baseAlpha * leaf.alphaScale).toFixed(3);
          drawLeaf(ctx, px, leaf.y, leaf.size, leaf.rot, `rgba(${color}, ${alpha})`);
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const startLoop = () => {
      if (rafId === null && !document.hidden) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    resize();
    startLoop();

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopLoop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [shouldRender, activeSeason]);

  if (!shouldRender || !activeSeason) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="seasonal-overlay-canvas"
      data-season={activeSeason}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[35] h-full w-full"
    />
  );
};
