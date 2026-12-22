import type { Levels, Result } from "./api";

export type Tier = "count" | "big" | "super" | "mega" | "jackpot";
export type Prize = { stake: number; multiplier: number; jackpot: boolean };
export const labels: Record<Tier,string> = {
  count:"Выигрыш", big:"BIG WIN", super:"SUPER WIN", mega:"MEGA WIN", jackpot:"JACKPOT",
};

export function prizeOf({stake,draw}: Result): Prize {
  return {stake,multiplier:draw.multiplier,jackpot:draw.bonus === "SEVENS" && draw.cells.length === 15 &&
    draw.cells.every(icon => icon === "SEVEN")};
}

type Segment = { tier:Tier; from:number; to:number; start:number; end:number; holdUntil:number };
export function sequence({stake,multiplier,jackpot}: Prize, levels: Levels) {
  const cents = Math.round(stake*100);
  const total = cents * multiplier;
  const stages: Segment[] = [];
  let start = 0;
  // A fractional stake can put the first 10× milestone below one point.
  let from = cents*10 < 100 ? 1 : 100;
  function add(tier: Tier, target: number, duration: number, hold: number) {
    const to = Math.round(cents * Math.min(target, multiplier));
    const end = start + (from === to ? 0 : duration);
    stages.push({tier,from,to,start,end,holdUntil:end+hold});
    from = to;
    start = end+hold;
  }
  if (multiplier <= 10) return stages;
  add("count",10,730,0);
  // Pause on the boundary with the newly earned title, then resume counting.
  function milestone(tier:Tier, next:number) {
    add(tier, from/cents, 0, 440);
    if (from < total) add(tier, next, 820, 0);
  }
  milestone("big",levels.superWin);
  if (multiplier >= levels.superWin) milestone("super",levels.megaWin);
  if (multiplier >= levels.megaWin) milestone("mega",multiplier);
  if (jackpot) add("jackpot",multiplier,0,2450);
  else stages[stages.length-1].holdUntil += 1250;
  return stages;
}

export function frameAt(stages: Segment[], elapsed:number) {
  const last = stages[stages.length-1];
  const current = stages.find(s=>elapsed<s.holdUntil) ?? last;
  const progress = current.end === current.start ? 1 : Math.max(0,Math.min(1,(elapsed-current.start)/(current.end-current.start)));
  // Ease in after each pause and settle exactly on the last cent.
  const eased = progress*progress*(3-2*progress);
  const amount = current.from + Math.round((current.to-current.from)*eased);
  return { tier:current.tier, amount:amount/100, counting:progress < 1, done:elapsed>=last.holdUntil };
}
