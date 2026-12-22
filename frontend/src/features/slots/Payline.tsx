import type { Result } from "./api";

export function winningPath(draw: Result["draw"], lines: string[] = []) {
  if (draw.line == null) return "";
  // Reel-major indices recorded on the spin remain valid after payline edits.
  return draw.highlights?.map(i => i%3).join("") ?? lines[draw.line]?.slice(0,draw.matched) ?? "";
}

export function Payline({path, small=false}: {path:string; small?:boolean}) {
  return <svg viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true"
    className={small ? "slot-line-mini" : "slot-line"}>
    <polyline points={Array.from(path,(row,i) => (i*100+50)+","+(Number(row)*100+50)).join(" ")}
      fill="none" stroke="#fff38a" strokeWidth={small ? 9 : 4} strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function LinePreview({path}: {path:string}) {
  return <svg viewBox="0 0 50 30" className="w-12 max-w-[75%]" aria-hidden="true">
    {Array.from({length:15},(_,n) => <rect key={n} x={1+Math.floor(n/3)*10} y={1+n%3*10} rx="1.5" width="8" height="8"
      className={Number(path[Math.floor(n/3)]) === n%3 ? "fill-primary" : "fill-current opacity-20"}/>)}
  </svg>;
}
