import { useEffect, useRef } from "react";
import type { SpinOutcome } from "@/features/lottery/lib/casinoAudio";
import "./casinoWheel.css";

interface LotteryEffectsOverlayProps {
  effect: SpinOutcome | null;
  effectKey: number;
  onComplete?: () => void;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
}

const FIREWORK_COLORS = [
  "#fde047",
  "#f59e0b",
  "#34d399",
  "#38bdf8",
  "#f472b6",
  "#a78bfa",
  "#ffffff",
];

export const LotteryEffectsOverlay = ({
  effect,
  effectKey,
  onComplete,
}: LotteryEffectsOverlayProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!effect) return;

    if (effect === "lose") {
      const timer = window.setTimeout(() => {
        onCompleteRef.current?.();
      }, 2200);
      return () => window.clearTimeout(timer);
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }

    const totalDurationMs = effect === "jackpot" ? 3800 : 3200;
    const endTimer = window.setTimeout(() => {
      onCompleteRef.current?.();
    }, totalDurationMs);

    if (!ctx) {
      return () => window.clearTimeout(endTimer);
    }

    const updateSize = () => {
      canvas.width = window.innerWidth || 1280;
      canvas.height = window.innerHeight || 720;
    };
    updateSize();
    window.addEventListener("resize", updateSize);

    const particles: FireworkParticle[] = [];
    const spawnBurst = (cx: number, cy: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 2.2 + Math.random() * 6.5;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.012,
          size: 2.2 + Math.random() * 2.6,
          color: FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)],
        });
      }
    };

    const burstCount = effect === "jackpot" ? 8 : 5;
    const burstTimers: number[] = [];
    for (let b = 0; b < burstCount; b++) {
      const delay = b * (effect === "jackpot" ? 320 : 380);
      const tId = window.setTimeout(() => {
        const w = canvas.width;
        const h = canvas.height;
        const cx = w * (0.18 + Math.random() * 0.64);
        const cy = h * (0.15 + Math.random() * 0.42);
        spawnBurst(cx, cy, effect === "jackpot" ? 64 : 48);
      }, delay);
      burstTimers.push(tId);
    }

    let rafId = 0;
    const tick = () => {
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.09;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(endTimer);
      window.removeEventListener("resize", updateSize);
      for (const id of burstTimers) {
        window.clearTimeout(id);
      }
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [effect, effectKey]);

  if (!effect) {
    return null;
  }

  if (effect === "lose") {
    return (
      <div
        key={`lose-${effectKey}`}
        data-testid="lottery-lose-overlay"
        aria-hidden="true"
        className="casino-lose-overlay"
      />
    );
  }

  return (
    <canvas
      key={`fw-${effectKey}`}
      ref={canvasRef}
      data-testid="lottery-fireworks-overlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] h-full w-full"
    />
  );
};
