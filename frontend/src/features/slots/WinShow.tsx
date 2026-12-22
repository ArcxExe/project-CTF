import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Crown, Star } from "lucide-react";
import { JackpotEffects } from "./JackpotEffects";
import { frameAt, labels, sequence, type Prize, type Tier } from "./winSequence";
import type { Levels } from "./api";
import "./wins.css";

const format = new Intl.NumberFormat("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2});
export type ShowSound = { stage:(tier:Tier,speed:number)=>void; tick:(tier:Tier)=>void; hush:()=>void };

export function WinShow({prize,levels,sound,onDone}:{
  prize:Prize; levels:Levels; sound:ShowSound; onDone:()=>void;
}) {
  const steps = useMemo(()=>sequence(prize,levels),
    [prize.stake,prize.multiplier,prize.jackpot,levels.superWin,levels.megaWin]);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [skip,setSkip] = useState(false);
  const speed = reduced || skip ? 1 : levels.speedPercent/100;
  const [frame,setFrame] = useState(()=>frameAt(steps,reduced ? Infinity : 0));
  const latest = useRef({onDone,sound});
  latest.current = {onDone,sound};
  useEffect(()=>{
    const start = performance.now();
    let id = 0;
    let previous: Tier | undefined;
    let lastTick = 0;
    function update(now:number) {
      const t = (now-start)*speed;
      const next = frameAt(steps,skip || reduced ? Infinity : t);
      if (next.tier !== previous) {
        latest.current.sound.stage(next.tier,speed);
        previous = next.tier;
      }
      if (next.counting && t-lastTick > 64) {
        latest.current.sound.tick(next.tier);
        lastTick = t;
      }
      setFrame(next);
      if ((skip || reduced) ? t >= 1450 : next.done) latest.current.onDone();
      else id = requestAnimationFrame(update);
    }
    id = requestAnimationFrame(update);
    return () => { cancelAnimationFrame(id); latest.current.sound.hush(); };
  },[steps,skip,reduced,speed]);
  const value = format.format(frame.amount);
  const total = format.format(Math.round(prize.stake*100)*prize.multiplier/100);
  const final = frame.tier === steps[steps.length-1].tier && value === total;
  return <button type="button" className={"win-show win-"+frame.tier}
    style={{"--win-speed":speed} as CSSProperties}
    aria-label={final ? "Закрыть выигрыш" : "Показать итог"} onClick={()=>final ? onDone() : setSkip(true)}>
    {frame.tier==="jackpot" && !reduced && <JackpotEffects speed={speed}/>}
    <span key={frame.tier} className="win-emblem">
      {!reduced && <span className="win-burst" aria-hidden="true">
        {Array.from({length:20},(_,i)=><i key={i} style={{transform:"rotate("+i*18+"deg)"}}/>)}
      </span>}
      <span className="win-stars"><Star/><Crown/><Star/></span>
      <span className="win-title">{labels[frame.tier]}</span>
    </span>
    <span className={"win-amount"+(total.length>9 ? " win-long" : "")}>
      <span className="win-digits">
        <span aria-hidden="true">{total.replace(/\d/g,"0")}</span>
        <span>{value}</span>
      </span>
      <small>б.</small>
    </span>
    <span className="win-summary">{final ? "Выплата со ставкой · "+prize.multiplier+"×" : "Нажмите, чтобы пропустить"}</span>
  </button>;
}
