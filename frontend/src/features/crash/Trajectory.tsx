import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Flight, Result } from "./api";

// This is a visual milestone only. The flight limit must never scale the arc.
export const CRUISE_MULTIPLIER = 10;
const cruiseTime = Math.log2(CRUISE_MULTIPLIER);
const arcLength = Math.log1p(2 * cruiseTime);

type Props = {
  flight: Flight | null;
  result?: Result;
  elapsedMs: number;
  children: ReactNode;
};

const sparks = Array.from({length:32}, (_,i) =>
  <circle key={i} r={0.65 + (i%5)*0.32} fill={["#fff9dd","#fab5ff","#ffba50","#fff"][i%4]}/>);

export function Trajectory({flight, result, elapsedMs, children}:Props) {
  const track = useRef<SVGSVGElement>(null);
  const plume = useRef<SVGPathElement>(null);
  const particles = useRef<SVGGElement>(null);
  const vehicle = useRef<HTMLDivElement>(null);
  const elapsed = useRef(elapsedMs);
  useLayoutEffect(() => { elapsed.current = elapsedMs; },[elapsedMs]);

  useLayoutEffect(() => {
    const svg = track.current!, path = plume.current!, ship = vehicle.current!;
    const dots = Array.from(particles.current!.children);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const end = Math.log2(result?.multiplier ?? 1);
    let frame = 0;
    let width = 0, height = 0;
    const born = performance.now();
    const initial = elapsed.current;
    function draw(now:number) {
      // Only cosmetic motion continues without a fresh server sample.
      const phase = initial + now - born;
      const time = flight ? elapsed.current / (1000 * flight.seconds) : end;
      const progress = Math.min(1, Math.log1p(2 * time) / arcLength);
      const p = reduced && flight ? .42 : progress;
      const x = width*(.135 + .735*p);
      const y = height*(.76 - .09*p - .395*p*p);
      const angle = Math.atan2(height*(.09+.79*p),width*.735);
      const power = !flight || reduced ? 0 : Math.min(1,phase/480);
      const bank = flight ? (1-power)*24 : result ? 0 : 24;
      const cruise = flight && time >= cruiseTime ? Math.max(0,phase - cruiseTime * flight.seconds * 1000) : 0;
      const lift = power * (2.6 * Math.sin(phase*.0035) + height * .016 * Math.sin(cruise*.002));
      ship.style.transform = `translate3d(${x}px,${y+lift}px,0) translate(-50%,-50%) rotate(${90-angle*180/Math.PI-bank}deg)`;
      path.setAttribute("d",`M${width*.135} ${height*.76} Q${width*(.135+.3675*p)} ${height*(.76-.045*p)} ${x} ${y+lift}`);
      const burst = Math.min(1, (now-born)/880);
      if (!reduced && (flight || result)) {
        const radius = Math.min(width*.06, 48);
        dots.forEach((dot,i) => {
          const seed = (i*.618034)%1;
          const age = flight ? (seed + phase/(550+19*i))%1 : burst;
          const distance = radius*(.55 + age*(1.7+seed*2.6));
          const spread = Math.sin(i*73 + age*3.5)*age*radius*.52;
          const phi = i*2.4;
          const dx = flight ? -distance*Math.cos(angle) + spread*Math.sin(angle) :
            Math.sin(phi)*burst*radius*(1.1+2*seed);
          const dy = flight ? distance*Math.sin(angle) + spread*Math.cos(angle) + lift :
            Math.cos(phi)*burst*radius*(1.1+2*seed) + burst*burst*32;
          dot.setAttribute("cx",String(x+dx));
          dot.setAttribute("cy",String(y+dy));
          dot.setAttribute("opacity",String((1-age)*(flight ? power : 1)));
        });
      }
      if (!reduced && (flight || (result && burst<1))) frame = requestAnimationFrame(draw);
    }
    function resize() {
      width = svg.clientWidth;
      height = svg.clientHeight;
      cancelAnimationFrame(frame);
      draw(performance.now());
    }
    resize();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(svg);
    return () => { observer?.disconnect(); cancelAnimationFrame(frame); };
  },[flight,result?.flight.id,result?.multiplier]);

  return <>
    <svg className="flight-track" ref={track} aria-hidden>
      <defs>
        <linearGradient id="ion" x2="1" y2="0">
          <stop stopColor="#926aff" stopOpacity=".1"/><stop offset=".45" stopColor="#af74ff"/>
          <stop offset=".84" stopColor="#ff9ada"/><stop offset="1" stopColor="#ffb24c"/>
        </linearGradient>
        <path ref={plume} id="flight-arc"/>
      </defs>
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M13.5 76 Q50.25 71.5 87 27.5" stroke="#ede3ff" strokeOpacity=".28" fill="none"
          strokeDasharray="3 8" vectorEffect="non-scaling-stroke" strokeWidth="1.6"/>
      </svg>
      <g strokeLinecap="round" fill="none" stroke="url(#ion)">
        <use href="#flight-arc" strokeWidth="26" opacity=".2" className="flight-glow"/>
        <use href="#flight-arc" strokeWidth="11" opacity=".35"/>
        <use href="#flight-arc" strokeWidth="5"/>
        <use href="#flight-arc" stroke="#fff6e4" strokeWidth="1.6" opacity=".88"/>
        {flight && <use href="#flight-arc" className="flight-stream" stroke="#fff" strokeWidth="3" strokeDasharray="14 106"/>}
      </g>
      <g ref={particles} opacity={flight || result ? 1 : 0}>{sparks}</g>
    </svg>
    <div ref={vehicle} className="flight-object" aria-hidden>{children}</div>
  </>;
}
