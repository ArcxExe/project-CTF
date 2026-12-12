import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/shared/lib/cn";
import "./casinoWheel.css";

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
  casinoMode?: boolean;
  className?: string;
}

interface ComputedSector extends WheelSector {
  startAngle: number;
  endAngle: number;
  midAngle: number;
}

const BULB_COUNT = 24;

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
  casinoMode = true,
  className,
}: LotteryWheelProps) => {
  const [rotation, setRotation] = useState(0);
  const rotationRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const onSpinEndRef = useRef(onSpinEnd);
  onSpinEndRef.current = onSpinEnd;

  const uid = useId().replace(/:/g, "");
  const goldGradId = `gold-rim-${uid}`;
  const hubGradId = `gold-hub-${uid}`;
  const glossGradId = `wheel-gloss-${uid}`;

  const computed = useMemo(() => computeVisualSectors(sectors), [sectors]);

  useEffect(() => {
    if (!spinning || targetIndex == null || targetIndex < 0 || targetIndex >= computed.length) {
      return;
    }

    const sector = computed[targetIndex];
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
      onSpinEndRef.current?.();
    }, durationMs);

    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [spinKey, spinning, targetIndex, computed]);

  const cx = 180;
  const cy = 180;
  const radius = 150;
  const bezelRadius = 172;

  const bulbs = useMemo(() => {
    const items: Array<{ x: number; y: number; even: boolean }> = [];
    for (let i = 0; i < BULB_COUNT; i++) {
      const pos = polarToCartesian(cx, cy, 162, (360 / BULB_COUNT) * i);
      items.push({ x: pos.x, y: pos.y, even: i % 2 === 0 });
    }
    return items;
  }, []);

  return (
    <div
      className={cn(
        "relative mx-auto flex flex-col items-center justify-center select-none",
        spinning && "casino-wheel--spinning",
        className,
      )}
      style={{ maxWidth: size }}
    >
      {/* Casino top pointer */}
      <div
        className={cn(
          "relative z-10 -mb-4 flex justify-center",
          spinning && "casino-pointer--spinning",
        )}
        aria-hidden="true"
      >
        <svg width="34" height="30" viewBox="0 0 28 26" className="drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)]">
          <defs>
            <linearGradient id={`ptr-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <polygon points="14,24 2,3 26,3" fill={`url(#ptr-${uid})`} stroke="#ffffff" strokeWidth="1.8" />
          <circle cx="14" cy="7" r="3" fill="#ef4444" stroke="#fef08a" strokeWidth="1" />
        </svg>
      </div>

      <div className="relative w-full aspect-square">
        <svg
          viewBox="0 0 360 360"
          className="h-full w-full drop-shadow-[0_14px_30px_rgba(0,0,0,0.55)]"
          role="img"
          aria-label="Лотерейное колесо"
        >
          <defs>
            <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="30%" stopColor="#f59e0b" />
              <stop offset="65%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
            <radialGradient id={hubGradId} cx="35%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </radialGradient>
            <radialGradient id={glossGradId} cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
              <stop offset="55%" stopColor="rgba(255,255,255,0.03)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.2)" />
            </radialGradient>
          </defs>

          {/* Static outer luxury gold bezel + blinking bulbs */}
          {casinoMode ? (
            <g>
              <circle cx={cx} cy={cy} r={bezelRadius + 4} fill={`url(#${goldGradId})`} />
              <circle cx={cx} cy={cy} r={bezelRadius - 2} fill="#160a2c" stroke="#fef08a" strokeWidth="1.5" />
              {bulbs.map((b, i) => (
                <circle
                  key={i}
                  cx={b.x}
                  cy={b.y}
                  r="4.2"
                  fill={b.even ? "#fef08a" : "#fb923c"}
                  className={b.even ? "casino-bulb-even" : "casino-bulb-odd"}
                />
              ))}
              <circle cx={cx} cy={cy} r={radius + 4} fill={`url(#${goldGradId})`} />
            </g>
          ) : (
            <circle cx={cx} cy={cy} r={radius + 6} fill="#0f172a" />
          )}

          {/* Rotating sectors + divider pegs */}
          <g
            style={{
              transform: `rotate(${rotation}deg)`,
              transformOrigin: `${cx}px ${cy}px`,
              transition: spinning
                ? "transform 4s cubic-bezier(0.15, 0.85, 0.25, 1)"
                : "transform 0.3s ease-out",
            }}
          >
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
                const pegPos = polarToCartesian(cx, cy, radius - 4, sector.startAngle);
                const textRotation = sector.midAngle - 90;
                const flipText = sector.midAngle > 180;
                return (
                  <g key={sector.id ?? `${idx}-${sector.label}`}>
                    <path
                      d={path}
                      fill={sector.color}
                      stroke="#fef08a"
                      strokeWidth="1.6"
                    />
                    <text
                      x={textPos.x}
                      y={textPos.y}
                      fill="#ffffff"
                      fontSize={computed.length > 8 ? "10" : "11.5"}
                      fontWeight="800"
                      textAnchor="middle"
                      dominantBaseline="central"
                      transform={`rotate(${flipText ? textRotation + 180 : textRotation}, ${textPos.x}, ${textPos.y})`}
                      style={{ textShadow: "0 1px 3px rgba(0,0,0,0.75)" }}
                    >
                      {truncateLabel(sector.label, computed.length > 8 ? 12 : 16)}
                    </text>
                    {casinoMode && (
                      <circle
                        cx={pegPos.x}
                        cy={pegPos.y}
                        r="3"
                        fill="#fef08a"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                    )}
                  </g>
                );
              })
            )}
          </g>

          {/* Glossy enamel overlay */}
          {casinoMode && (
            <circle cx={cx} cy={cy} r={radius} fill={`url(#${glossGradId})`} pointerEvents="none" />
          )}

          {/* Luxury gold medallion center hub */}
          <circle cx={cx} cy={cy} r="28" fill="#160a2c" stroke="#fef08a" strokeWidth="2.5" />
          <circle cx={cx} cy={cy} r="22" fill={`url(#${hubGradId})`} />
          <polygon
            points={`${cx},${cy - 10} ${cx + 3},${cy - 3} ${cx + 10},${cy - 3} ${cx + 4},${cy + 2} ${cx + 6},${cy + 9} ${cx},${cy + 5} ${cx - 6},${cy + 9} ${cx - 4},${cy + 2} ${cx - 10},${cy - 3} ${cx - 3},${cy - 3}`}
            fill="#fffbeb"
          />
        </svg>
      </div>
    </div>
  );
};
