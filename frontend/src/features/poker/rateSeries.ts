import type { RatePoint, Rates } from "./api";

export function rateSeries(history: RatePoint[], source: keyof Rates, days: number, now: number) {
  if (!history.length) return null;
  const end = Math.max(now, history[history.length - 1].at);
  const start = Math.max(history[0].at, days ? end - days * 86400000 : 0);
  const points: { at: number; value: number }[] = [];
  for (const row of history) {
    // Carry the last known rate into the window, without extrapolating before the first record.
    const at = Math.max(start, row.at);
    if (points[points.length - 1]?.at === at) points.pop();
    if (points[points.length - 1]?.value !== row[source]) points.push({ at, value: row[source] });
  }
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const low = points.reduce((min, p) => Math.min(min, p.value), first);
  const high = points.reduce((max, p) => Math.max(max, p.value), first);
  const x = (at: number) => 100 * (at - start) / Math.max(1, end - start);
  const y = (value: number) => high === low ? 50 : 90 - 80 * (value - low) / (high - low);
  const line = points.map((p, i) => (i ? "L" : "M") + x(p.at) + " " + y(p.value)).join("") + "L100 " + y(last);
  return { points, start, end, low, high, change: (last - first) / first, line, x, y };
}
