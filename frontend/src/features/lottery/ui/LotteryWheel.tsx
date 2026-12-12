import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/shared/lib/cn";

export interface WheelSector {
  id?: string | null;
  label: string;
  weight: number;
  probabilityPercent?: number;
  color: string;
}

interface LotteryWheelProps {
  sectors: WheelSector[];
  spinning?: boolean;
  targetIndex?: number | null;
  spinKey?: number;
  onSpinEnd?: () => void;
  size?: number;
  className?: string;
}

interface ComputedSector extends WheelSector {
  startAngle: number;
  endAngle: number;
  midAngle: number;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return [
    "M", cx, cy,
    "L", start.x.toFixed(3), start.y.toFixed(3),
    "A", r, r, 0, largeArc, 0, end.x.toFixed(3), end.y.toFixed(3),
    "Z",
  ].join(" ");
}

function computeVisualSectors(sectors: WheelSector[]): ComputedSector[] {
  if (sectors.length === 0) {
    return [];
  }
  const safeWeights = sectors.map((s) => (Number.isFinite(s.weight) && s.weight > 0 ? s.weight : 1));
  const totalWeight = safeWeights.reduce((acc, w) => acc + w, 0);
  const minAngle = sectors.length <= 12 ? 16 : Math.max(8, 180 / sectors.length);
  const rawAngles = safeWeights.map((w) => (w / totalWeight) * 360);

  // Enforce a readable minimum angle while preserving total 360°
  const clamped = rawAngles.map((a) => Math.max(a, minAngle));
  const clampedSum = clamped.reduce((acc, a) => acc + a, 0);
  const normalized = clamped.map((a) => (a / clampedSum) * 360);

  let cursor = 0;
  return sectors.map((sector, idx) => {
    const span = normalized[idx];
    const startAngle = cursor;
    const endAngle = cursor + span;
    const midAngle = startAngle + span / 2;
    cursor = endAngle;
    return {
      ...sector,
      startAngle,
      endAngle,
      midAngle,
    };
  });
}

function truncateLabel(text: string, maxLen = 16): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

export const LotteryWheel = ({
  sectors,
  spinning = false,
  targetIndex = null,
  spinKey = 0,
  onSpinEnd,
  size = 340,
  className,
}: LotteryWheelProps) => {
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const computed = useMemo(() => computeVisualSectors(sectors), [sectors]);

  useEffect(() => {
    if (!spinning || targetIndex == null || targetIndex < 0 || targetIndex >= computed.length) {
      return;
    }

    const sector = computed[targetIndex];
    // Pointer is at top (0 deg). To align sector.midAngle to 0 deg, wheel rotation mod 360 = (360 - midAngle).
    const desiredMod = (360 - (sector.midAngle % 360) + 360) % 360;
    const currentMod = ((rotationRef.current % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const extraTurns = 5 * 360;
    const nextRotation = rotationRef.current + extraTurns + deltaMod;

    rotationRef.current = nextRotation;
    setRotation(nextRotation);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const durationMs = prefersReducedMotion ? 150 : 4100;
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      onSpinEnd?.();
    }, durationMs);

    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [spinKey, spinning, targetIndex, computed, onSpinEnd]);

  const cx = 180;
  const cy = 180;
  const radius = 164;

  return (
    <div
      className={cn("relative mx-auto flex flex-col items-center justify-center select-none", className)}
      style={{ maxWidth: size }}
    >
      {/* Top pointer */}
      <div className="relative z-10 -mb-3 flex justify-center" aria-hidden="true">
        <svg width="28" height="24" viewBox="0 0 28 24" className="drop-shadow-md">
          <polygon points="14,22 2,2 26,2" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
        </svg>
      </div>

      <div className="relative w-full aspect-square">
        <svg
          viewBox="0 0 360 360"
          className="h-full w-full drop-shadow-md"
          role="img"
          aria-label="Лотерейное колесо"
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: spinning
              ? "transform 4s cubic-bezier(0.15, 0.85, 0.25, 1)"
              : "transform 0.3s ease-out",
          }}
        >
          <circle cx={cx} cy={cy} r={radius + 6} fill="currentColor" className="text-border" />
          <circle cx={cx} cy={cy} r={radius + 2} fill="#0f172a" />

          {computed.length === 0 ? (
            <circle cx={cx} cy={cy} r={radius} fill="#334155" />
          ) : computed.length === 1 ? (
            <g>
              <circle cx={cx} cy={cy} r={radius} fill={computed[0].color} />
              <text
                x={cx}
                y={cy - 44}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="14"
                fontWeight="700"
              >
                {truncateLabel(computed[0].label, 20)}
              </text>
            </g>
          ) : (
            computed.map((sector, idx) => {
              const path = describeArc(cx, cy, radius, sector.startAngle, sector.endAngle);
              const textPos = polarToCartesian(cx, cy, radius * 0.62, sector.midAngle);
              const textRotation = sector.midAngle - 90;
              const flipText = sector.midAngle > 180;
              return (
                <g key={sector.id ?? `${idx}-${sector.label}`}>
                  <path
                    d={path}
                    fill={sector.color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={textPos.x}
                    y={textPos.y}
                    fill="#ffffff"
                    fontSize={computed.length > 8 ? "10.5" : "12"}
                    fontWeight="700"
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${flipText ? textRotation + 180 : textRotation}, ${textPos.x}, ${textPos.y})`}
                    style={{ textShadow: "0 1px 2px rgba(0,0,0,0.45)" }}
                  >
                    {truncateLabel(sector.label, computed.length > 8 ? 12 : 16)}
                  </text>
                </g>
              );
            })
          )}

          {/* Center hub */}
          <circle cx={cx} cy={cy} r="24" fill="#ffffff" stroke="#0f172a" strokeWidth="4" />
          <circle cx={cx} cy={cy} r="9" fill="#0f172a" />
        </svg>
      </div>
    </div>
  );
};
