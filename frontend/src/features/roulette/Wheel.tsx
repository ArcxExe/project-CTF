import { useEffect, useMemo, useRef, useState } from "react";
import { startRouletteBallSound } from "@/features/lottery/lib/casinoAudio";
import { AMERICAN_WHEEL_ORDER, pocketColor, pocketIndex } from "./wheelOrder";

const CX = 50;
const CY = 50;
const R_INNER = 30.5;
const R_OUTER = 45.8;
const R_WOOD_RIM = 49.2;

function rad(deg: number) {
  return (deg * Math.PI) / 180;
}

/** Сужающаяся золотая перемычка: шире у центра, уже у внешнего шарика. */
function taperedArm(
  deg: number,
  innerR: number,
  outerR: number,
  innerHalf: number,
  outerHalf: number,
) {
  const a = rad(deg);
  const nx = Math.cos(a + Math.PI / 2);
  const ny = Math.sin(a + Math.PI / 2);
  const ix = innerR * Math.cos(a);
  const iy = innerR * Math.sin(a);
  const ox = outerR * Math.cos(a);
  const oy = outerR * Math.sin(a);
  return [
    `${ix + nx * innerHalf},${iy + ny * innerHalf}`,
    `${ox + nx * outerHalf},${oy + ny * outerHalf}`,
    `${ox - nx * outerHalf},${oy - ny * outerHalf}`,
    `${ix - nx * innerHalf},${iy - ny * innerHalf}`,
  ].join(" ");
}

function WheelArt() {
  const n = AMERICAN_WHEEL_ORDER.length;
  const slice = 360 / n;
  const starArms = [-90, 0, 90, 180];
  const tipR = 10.5;
  const ballR = 1.55;

  const { segments, dividers } = useMemo(() => {
    const segs: JSX.Element[] = [];
    const divs: JSX.Element[] = [];
    for (let i = 0; i < n; i++) {
      const code = AMERICAN_WHEEL_ORDER[i];
      const a0 = i * slice - 90;
      const a1 = a0 + slice;
      const x0 = CX + R_INNER * Math.cos(rad(a0));
      const y0 = CY + R_INNER * Math.sin(rad(a0));
      const x1 = CX + R_OUTER * Math.cos(rad(a0));
      const y1 = CY + R_OUTER * Math.sin(rad(a0));
      const x2 = CX + R_OUTER * Math.cos(rad(a1));
      const y2 = CY + R_OUTER * Math.sin(rad(a1));
      const x3 = CX + R_INNER * Math.cos(rad(a1));
      const y3 = CY + R_INNER * Math.sin(rad(a1));
      const c = pocketColor(code);
      const fill = c === "red" ? "#c41e2a" : c === "black" ? "#141414" : "#0a9e52";
      const mid = (a0 + a1) / 2;
      const lx = CX + 38.2 * Math.cos(rad(mid));
      const ly = CY + 38.2 * Math.sin(rad(mid));
      segs.push(
        <g key={code}>
          <path
            d={`M${x0},${y0} L${x1},${y1} A${R_OUTER},${R_OUTER} 0 0,1 ${x2},${y2} L${x3},${y3} A${R_INNER},${R_INNER} 0 0,0 ${x0},${y0}`}
            fill={fill}
            stroke="#f0d878"
            strokeWidth={0.42}
          />
          <text
            x={lx}
            y={ly}
            fill="#fff"
            fontSize={code === "00" ? 2.5 : 3.1}
            fontFamily="Georgia, serif"
            fontWeight={600}
            textAnchor="middle"
            dominantBaseline="middle"
            transform={`rotate(${mid + 90}, ${lx}, ${ly})`}
          >
            {code}
          </text>
        </g>,
      );
      const bx = CX + R_OUTER * Math.cos(rad(a0));
      const by = CY + R_OUTER * Math.sin(rad(a0));
      const ix = CX + R_INNER * Math.cos(rad(a0));
      const iy = CY + R_INNER * Math.sin(rad(a0));
      divs.push(
        <line
          key={`d-${i}`}
          x1={ix}
          y1={iy}
          x2={bx}
          y2={by}
          stroke="url(#rlGoldBright)"
          strokeWidth={0.55}
          strokeLinecap="round"
        />,
      );
    }
    return { segments: segs, dividers: divs };
  }, []);

  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Колесо рулетки">
      <defs>
        <linearGradient id="rlWood" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a56b38" />
          <stop offset="35%" stopColor="#dcb882" />
          <stop offset="65%" stopColor="#8f5a2e" />
          <stop offset="100%" stopColor="#5c3818" />
        </linearGradient>
        <radialGradient id="rlWoodBowl" cx="45%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#d4a574" />
          <stop offset="55%" stopColor="#8b5a30" />
          <stop offset="100%" stopColor="#4a2a14" />
        </radialGradient>
        <linearGradient id="rlGold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fff4c4" />
          <stop offset="45%" stopColor="#e8c547" />
          <stop offset="100%" stopColor="#a67c1a" />
        </linearGradient>
        <radialGradient id="rlGoldHub" cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#fff6c8" />
          <stop offset="42%" stopColor="#e0b43a" />
          <stop offset="100%" stopColor="#8d6414" />
        </radialGradient>
        <radialGradient id="rlGoldBall" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fff8d6" />
          <stop offset="55%" stopColor="#e6c04a" />
          <stop offset="100%" stopColor="#9a7018" />
        </radialGradient>
        <linearGradient id="rlGoldBright" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fff8dc" />
          <stop offset="50%" stopColor="#ffd700" />
          <stop offset="100%" stopColor="#c9a227" />
        </linearGradient>
      </defs>

      {/* Деревянная огранка */}
      <circle cx={CX} cy={CY} r={R_WOOD_RIM} fill="url(#rlWood)" />
      <circle cx={CX} cy={CY} r={R_WOOD_RIM} fill="none" stroke="#3d2410" strokeWidth={0.35} />
      <circle cx={CX} cy={CY} r={R_OUTER + 1.6} fill="none" stroke="url(#rlGold)" strokeWidth={1.1} />
      <circle cx={CX} cy={CY} r={R_OUTER + 0.5} fill="none" stroke="#fff8dc55" strokeWidth={0.25} />

      {/* Ложе дорожки */}
      <circle cx={CX} cy={CY} r={R_OUTER + 0.2} fill="#1a1208" />

      {segments}
      {dividers}

      <circle cx={CX} cy={CY} r={R_OUTER} fill="none" stroke="url(#rlGold)" strokeWidth={0.65} />
      <circle cx={CX} cy={CY} r={R_INNER} fill="none" stroke="url(#rlGold)" strokeWidth={0.65} />

      {/* Центральная деревянная чаша */}
      <circle cx={CX} cy={CY} r={R_INNER - 0.3} fill="url(#rlWoodBowl)" />
      <circle cx={CX} cy={CY} r={R_INNER - 0.3} fill="none" stroke="#5c3818" strokeWidth={0.3} />

      {/* Звезда: сужающиеся золотые перемычки от центра к шарикам */}
      <g transform={`translate(${CX}, ${CY})`}>
        <circle r={5.8} fill="url(#rlGoldHub)" stroke="#8a6410" strokeWidth={0.4} />
        {starArms.map(deg => (
          <polygon
            key={`arm-${deg}`}
            points={taperedArm(deg, 0.35, tipR - ballR * 0.35, 0.78, 0.26)}
            fill="url(#rlGold)"
            stroke="#7a5410"
            strokeWidth={0.16}
            strokeLinejoin="round"
          />
        ))}
        {starArms.map(deg => {
          const a = rad(deg);
          return (
            <circle
              key={deg}
              cx={tipR * Math.cos(a)}
              cy={tipR * Math.sin(a)}
              r={ballR}
              fill="url(#rlGoldBall)"
              stroke="#8a6410"
              strokeWidth={0.28}
            />
          );
        })}
        <circle r={2.15} fill="#ffffff" stroke="#f3f0e6" strokeWidth={0.18} />
      </g>
    </svg>
  );
}

export const SPIN_MS = 5500;
const BALL_TRACK = 5.6;
/** Центр шарика: весь диск в кармане, внутренний край вплотную к золотой грани. */
const BALL_POCKET = 16.2;
const DROP_AT = 0.58;
const LOCK_AT = 0.8;

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function clamp01(t: number) {
  return Math.min(1, Math.max(0, t));
}

/** Та же кривая, что раньше крутила колесо через CSS. */
function wheelEase(t: number) {
  const x1 = 0.12;
  const y1 = 0.78;
  const x2 = 0.18;
  const y2 = 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = sampleX(u) - t;
    const d = sampleDX(u);
    if (Math.abs(x) < 1e-5 || Math.abs(d) < 1e-5) break;
    u -= x / d;
  }
  return sampleY(clamp01(u));
}

export function Wheel({
  pocket,
  spinning,
  onSettled,
}: {
  pocket: string | null;
  spinning: boolean;
  onSettled?: () => void;
}) {
  const [rotation, setRotation] = useState(0);
  const [ballRotation, setBallRotation] = useState(0);
  const [ballTop, setBallTop] = useState(BALL_TRACK);
  const lastPocket = useRef<string | null>(null);
  const ballAngle = useRef(0);
  const wheelAngle = useRef(0);
  const frame = useRef(0);
  const stopSound = useRef<(() => void) | null>(null);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    stopSound.current?.();
    stopSound.current = null;
  }, []);

  useEffect(() => {
    if (!spinning) {
      lastPocket.current = null;
      stopSound.current?.();
      stopSound.current = null;
      return;
    }
    if (!pocket || pocket === lastPocket.current) return;
    lastPocket.current = pocket;
    const slice = 360 / AMERICAN_WHEEL_ORDER.length;
    const target = pocketIndex(pocket) * slice;
    const from = ballAngle.current;
    const landed = Math.random() * 360;
    const wheelFrom = wheelAngle.current;
    const current = ((wheelFrom % 360) + 360) % 360;
    const desired = ((landed - target - slice / 2) % 360 + 360) % 360;
    const delta = (desired - current + 360) % 360;
    const wheelTo = wheelFrom + 5 * 360 + delta;
    const wheelAt = (t: number) => wheelFrom + (wheelTo - wheelFrom) * wheelEase(t);
    const pocketAt = (t: number) => landed + (wheelAt(t) - wheelTo);

    let freeEnd = pocketAt(LOCK_AT);
    while (from - freeEnd < 6 * 360) freeEnd -= 360;
    const lockOffset = freeEnd - pocketAt(LOCK_AT);

    const started = performance.now();
    cancelAnimationFrame(frame.current);
    stopSound.current?.();
    stopSound.current = startRouletteBallSound(SPIN_MS, DROP_AT, LOCK_AT);

    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / SPIN_MS);
      const wheel = wheelAt(t);
      const angle = t < LOCK_AT
        ? from + (freeEnd - from) * easeOutCubic(t / LOCK_AT)
        : pocketAt(t) + lockOffset;

      let top = BALL_TRACK;
      if (t >= DROP_AT) {
        const u = easeOutCubic(clamp01((t - DROP_AT) / (LOCK_AT - DROP_AT)));
        top = BALL_TRACK + (BALL_POCKET - BALL_TRACK) * u;
      }

      wheelAngle.current = wheel;
      ballAngle.current = angle;
      setRotation(wheel);
      setBallRotation(angle);
      setBallTop(top);
      if (t < 1) frame.current = requestAnimationFrame(tick);
      else {
        stopSound.current?.();
        stopSound.current = null;
        wheelAngle.current = wheelTo;
        ballAngle.current = pocketAt(1) + lockOffset;
        setRotation(wheelTo);
        setBallRotation(ballAngle.current);
        setBallTop(BALL_POCKET);
        onSettledRef.current?.();
      }
    };
    frame.current = requestAnimationFrame(tick);
  }, [pocket, spinning]);

  return (
    <div className="rl-wheel-wrap">
      <div className="rl-wheel-pin" aria-hidden>
        <span className="rl-wheel-pin__tip" />
      </div>
      <div
        className="rl-ball-orbit"
        style={{ transform: `rotateX(26deg) rotateZ(${ballRotation}deg)` }}
      >
        <div className="rl-ball" style={{ top: `${ballTop}%` }} />
      </div>
      <div
        className="rl-wheel"
        style={{ transform: `rotateX(26deg) rotateZ(${rotation}deg)` }}
      >
        <WheelArt />
      </div>
    </div>
  );
}
