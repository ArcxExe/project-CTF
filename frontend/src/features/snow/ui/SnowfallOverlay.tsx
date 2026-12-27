import { useEffect, useRef, useState } from "react";
import { useSnowStore } from "@/features/snow/model/snowStore";
import { useThemeStore, type Theme } from "@/features/theme/model/themeStore";

interface SnowPalette {
  rgb: string;
  baseAlpha: number;
}

const SNOW_PALETTES: Record<Theme, SnowPalette> = {
  warm: { rgb: "235, 244, 255", baseAlpha: 0.44 },
  graphite: { rgb: "232, 243, 255", baseAlpha: 0.44 },
  dark: { rgb: "226, 240, 255", baseAlpha: 0.45 },
  light: { rgb: "100, 148, 212", baseAlpha: 0.42 },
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

function getFlakeCount(width: number): number {
  return Math.min(55, Math.max(24, Math.round(width / 28)));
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

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const SnowfallOverlay = () => {
  const { isSeasonActive, isEnabled, syncSeason } = useSnowStore();
  const theme = useThemeStore((state) => state.theme);
  const themeRef = useRef<Theme>(theme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  themeRef.current = theme;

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

  const shouldRender = isSeasonActive && isEnabled && !reducedMotion;

  useEffect(() => {
    if (!shouldRender) {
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
    let rafId: number | null = null;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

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
    };

    const drawFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const palette = SNOW_PALETTES[themeRef.current] ?? SNOW_PALETTES.light;
      ctx.clearRect(0, 0, width, height);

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
  }, [shouldRender]);

  if (!shouldRender) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="snowfall-canvas"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[35] h-full w-full"
    />
  );
};
