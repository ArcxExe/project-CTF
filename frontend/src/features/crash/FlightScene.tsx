import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { CRUISE_MULTIPLIER, Trajectory } from "./Trajectory";
import { multiple, outcomes, type Flight, type Result } from "./api";
import { score } from "@/features/blackjack/History";
import "./flight.css";

function Rocket() {
  return <svg viewBox="-40 -60 80 150" className="flight-ship" aria-hidden>
    <defs>
      <linearGradient id="hull"><stop stopColor="#858acf"/><stop offset=".35" stopColor="#fff"/>
        <stop offset=".65" stopColor="#f8f5ff"/><stop offset="1" stopColor="#908cd1"/></linearGradient>
      <linearGradient id="fin"><stop stopColor="#ffad80"/><stop offset=".45" stopColor="#ff506d"/><stop offset="1" stopColor="#b22169"/></linearGradient>
      <linearGradient id="glass" x2=".7" y2="1"><stop stopColor="#abfbff"/><stop offset=".45" stopColor="#359eec"/><stop offset="1" stopColor="#3b208b"/></linearGradient>
    </defs>
    <g className="flight-flame">
      <path d="M-11 28 Q-16 46 0 84 Q16 46 11 28" fill="#ff6142"/>
      <path d="M-9 28 Q-9 45 0 66 Q9 45 9 28" fill="#ffcc4c"/>
      <path d="M-6 28 Q-6 43 0 53 Q6 43 6 28" fill="white"/>
    </g>
    <path d="M-12 18 L-14 31 H14 L12 18" fill="#53519a" stroke="#a9aaff" strokeWidth="2"/>
    <path d="M-14 0 Q-36 11 -30 37 L-9 21 H9 L30 37 Q36 11 14 0" fill="url(#fin)"/>
    <path d="M0 -57 Q-30 -24 -13 23 H13 Q30 -24 0 -57" fill="url(#hull)"/>
    <path d="M0 -57 Q-10 -47 -14 -32 Q0 -36 14 -32 Q10 -47 0 -57" fill="url(#fin)"/>
    <circle cy="-11" r="12" fill="#575597" stroke="white" strokeWidth="1.5"/>
    <circle cy="-11" r="9" fill="url(#glass)"/><ellipse cx="-3" cy="-15" rx="3" ry="1.6" fill="white"/>
    <path d="M0 3 Q-8 17 0 38 Q8 17 0 3" fill="url(#fin)"/>
  </svg>;
}

const stars = Array.from({length:94},(_,i) =>
  <circle key={i} cx={(i*271.38)%900} cy={(i*i*11.9+41)%400} r={i%9===0?1.8:0.9} opacity={.2+(i%6)*.13}/>);

function Sky() {
  return <svg className="flight-sky" viewBox="0 0 900 460" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <defs>
      <linearGradient id="planet" x1=".1" y1="0" x2=".6" y2=".8">
        <stop stopColor="#f9c3ec"/><stop offset=".3" stopColor="#b68aff"/><stop offset="1" stopColor="#482179"/>
      </linearGradient>
      <linearGradient id="ridge" x2="0" y2="1"><stop stopColor="#9352c9"/><stop offset="1" stopColor="#352268"/></linearGradient>
      <linearGradient id="horizon" x2="0" y2="1"><stop stopColor="#492477"/><stop offset="1" stopColor="#160f39"/></linearGradient>
    </defs>
    <g fill="#fff">{stars}</g>
    <g transform="translate(176 130) rotate(-26)" opacity=".85">
      <ellipse rx="82" ry="14" fill="none" stroke="#9583fe" strokeWidth="5"/>
      <circle r="43" fill="url(#planet)"/>
      <path d="M-42 -9 Q0 6 42 -9 M-35 -23 Q0 -13 35 -23" fill="none" stroke="#ffe2fe" opacity=".15" strokeWidth="6"/>
      <path d="M-82 0 A82 14 0 0 0 82 0" fill="none" stroke="#d4aeff" strokeWidth="6"/>
      <ellipse rx="90" ry="18" stroke="#b18cfc" fill="none" strokeOpacity=".6" strokeDasharray="185 280"/>
    </g>
    <circle cx="704" cy="85" r="14" fill="url(#planet)"/>
    <path d="M0 336 L90 298 175 345 269 304 300 317 331 309 465 355 597 297 686 325 735 304 782 316 900 244 V460H0" fill="url(#ridge)"/>
    <path d="M0 363 L90 330 184 361 233 347 387 393 551 335 667 356 789 301 852 317 900 294 V460H0" fill="url(#horizon)"/>
    <path d="M0 360 Q120 397 211 393 T430 426 Q690 410 900 326 V460 H0" fill="#201849"/>
    <path d="M0 403 Q310 481 535 429 T900 382 V460H0" fill="#13112f"/>
  </svg>;
}

// Interpolate only between confirmed samples. Never predict the next multiplier
// while the connection is slow or the final result is still in transit.
function useFlightTime(confirmed: number) {
  const [elapsed,setElapsed] = useState(confirmed);
  const shown = useRef(confirmed);
  useEffect(() => {
    const from = shown.current;
    const gap = confirmed - from;
    if (gap <= 0) return;
    const begin = performance.now();
    const duration = Math.min(gap,140);
    let frame: number;
    function advance(now: number) {
      const progress = Math.max(0,Math.min(1,(now - begin) / duration));
      shown.current = from + gap * progress;
      setElapsed(shown.current);
      if (progress < 1) frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  },[confirmed]);
  return elapsed;
}

export function FlightScene({flight,result,serverTime,settling,sound}: {
  flight:Flight|null;result?:Result;serverTime:number;settling?:boolean;sound:{muted:boolean;toggle:()=>void}
}) {
  const {muted} = sound;
  const elapsedMs = useFlightTime(flight ? Math.max(0,serverTime - Date.parse(flight.createdAt)) : 0);
  const done = flight ? undefined : result;
  const failed = done && done.outcome === "CRASH";
  const elapsed = elapsedMs / 1000;
  const x = flight ? Math.min(flight.autoAt ?? flight.cap, Math.floor(100 * 2 ** (elapsed / flight.seconds)) / 100)
    : done ? done.multiplier : 1;
  const unit = flight?.source === "CTF" ? 1 : 100;
  const profit = flight && Math.floor(Math.round(flight.stake * unit) * (Math.round(x * 100) - 100) / 100) / unit;
  return <div className={"flight-scene" + (failed ? " flight-failed" : "") + (done ? " flight-done" : "") + (flight ? " flight-live" : "")}>
    <Sky/>
    <div className="flight-hud">
      <span><i/>{settling ? "Ждём итог" : flight ? "В полёте" : done ? "Полёт завершён" : "На старте"}</span>
      <button type="button" aria-label={muted ? "Включить звук" : "Выключить звук"} aria-pressed={!muted}
        onClick={sound.toggle}>
        {muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}
        {muted ? "Без звука" : "Звук"}
      </button>
    </div>
    <div className="flight-display">
      <strong className={x >= CRUISE_MULTIPLIER && !failed ? "flight-gold" : undefined}>{multiple(x)}</strong>
      {!flight && <span role="status">{done ? outcomes[done.outcome] + " · " + score(+(done.delta + done.remaining).toFixed(2)) + " б."
        : "Готова к запуску"}</span>}
    </div>
    <Trajectory flight={flight} result={done} elapsedMs={elapsedMs}>
      {failed ? <div className="flight-burst"/> : done ? <div className="flight-saved"/> : <Rocket/>}
    </Trajectory>
    <div className="flight-caption">{settling ? "Получаем результат полёта" :
      flight ? "Прибыль · +" + profit?.toLocaleString("ru-RU") + " б.　" + elapsed.toFixed(1).replace(".",",")+" с"
      : done ? sourceLabelText(done) : "Заберите выигрыш до аварии"}</div>
  </div>;
}

function sourceLabelText(r:Result) {
  return r.remaining ? "Осталось распределить " + r.remaining.toLocaleString("ru-RU") + " б." :
    r.outcome === "CRASH" ? "Ставка потеряна" : "Баллы начислены";
}
