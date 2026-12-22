import { useEffect, useState, type PointerEvent } from "react";
import { ChartLine, Coins } from "lucide-react";
import { Modal } from "@/shared/ui/Modal/Modal";
import { poker, type RatePoint, type Rates } from "./api";
import { rateSeries } from "./rateSeries";
import "./rates.css";

const sources = { ctf: "CTF", lab: "ЛР", kt: "КТ" };
const labels = { ctf: "Баллы CTF", lab: "Баллы лабораторных работ", kt: "Баллы контрольных точек" };
type Source = keyof Rates;
const keys = Object.keys(sources) as Source[];
const periods = [[1, "24 ч"], [7, "7 д"], [30, "30 д"], [0, "Всё время"]] as const;
const number = (n: number) => n.toLocaleString("ru-RU");
const stamp = (at: number) => new Date(at).toLocaleString("ru-RU", {
  day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit",
});

// Indices on a 5 × 9 LED grid, clockwise from the top, with the middle bar last.
const segments = [
  [0, 1, 2, 3, 4], [4, 9, 14, 19, 24], [24, 29, 34, 39, 44],
  [40, 41, 42, 43, 44], [20, 25, 30, 35, 40], [0, 5, 10, 15, 20], [20, 21, 22, 23, 24],
];
const digits = ["012345", "12", "01643", "01623", "5612", "05623", "056432", "012", "0123456", "056123"]
  .map(code => {
    // Include both endpoints but light shared corners only once.
    const dots = new Set([...code].flatMap(segment => segments[Number(segment)]));
    return Array.from(dots, dot => <circle key={dot} cx={2 + 2 * (dot % 5)} cy={2 + 2 * Math.floor(dot / 5)} r={0.74}/>);
  });

function LedDisplay({ value }: { value: number }) {
  const text = String(value);
  // A leading one only lights the right edge of the digit.
  const inset = text.startsWith("1") ? 8 : 0;
  const width = text.length * 14 - 2 - inset;
  return <span className="rate-led" aria-hidden="true">
    <svg viewBox={inset + " 0 " + width + " 20"} width={width} height="20">
      {[...text].map((digit, i) => <g key={i} transform={"translate(" + i * 14 + ")"}>{digits[Number(digit)]}</g>)}
    </svg>
  </span>;
}

export function ChipRates({ rates, now }: { rates: Rates; now: number }) {
  const [source, select] = useState<Source | null>(null);
  return <section className="club-rates" aria-label="Курс фишек">
    <div><Coins size={22}/><div><b>Курс фишек</b><small>За 1 балл</small></div></div>
    {keys.map(key => <button key={key} onClick={() => select(key)}>
      {sources[key]} <strong>{number(rates[key])} ф.</strong>
    </button>)}
    <button className="rate-open" onClick={() => select("ctf")}><ChartLine size={17}/>График курса</button>
    {source && <Modal open title="Курс фишек" size="lg" onClose={() => select(null)}>
      <RateHistory rates={rates} now={now} source={source} select={select}/>
    </Modal>}
  </section>;
}

function RateHistory({ rates, now, source, select }: {
  rates: Rates; now: number; source: Source; select: (s: Source) => void;
}) {
  const [days, setDays] = useState(7);
  const [history, setHistory] = useState<RatePoint[] | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setHistory(undefined);
    poker.rateHistory().then(rows => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistory(null); });
    return () => { active = false; };
  }, [retry, rates.ctf, rates.lab, rates.kt]);

  const series = history && rateSeries(history, source, days, now);
  return <div className="rate-history">
    <div className="rate-board" role="group" aria-label="Фишки за один балл">
      <h3>Обмен баллов</h3>
      <div className="rate-columns" aria-hidden="true"><span>Баллы</span><span>Фишки</span></div>
      {keys.map(key => <button key={key} aria-pressed={source === key} onClick={() => select(key)}
        aria-label={labels[key] + ", 1 балл = " + number(rates[key]) + " ф."}>
        <LedDisplay value={1}/>
        <span className="rate-label">{labels[key]}</span>
        <LedDisplay value={rates[key]}/>
      </button>)}
    </div>
    <div className="rate-controls">
      <strong>График курса · {sources[source]}</strong>
      <div className="rate-period" role="group" aria-label="Период">
        {periods.map(([value, label]) => <button key={value} aria-pressed={days === value}
          onClick={() => setDays(value)}>{label}</button>)}
      </div>
    </div>
    {history === null ? <div className="rate-message" role="alert">Не удалось загрузить историю
      <button onClick={() => setRetry(retry + 1)}>Повторить</button></div>
      : !series ? <div className="rate-message" role="status">{history ? "История курса пока пуста" : "Загружаем курс…"}</div>
      : <RateChart key={source + days} series={series} source={source}/>}
    <p>Взнос возвращается по курсу, который действовал при обмене.</p>
  </div>;
}

function RateChart({ series, source }: { series: NonNullable<ReturnType<typeof rateSeries>>; source: Source }) {
  const { points, start, end, low, high, change, line, x, y } = series;
  const [cursor, setCursor] = useState<number | null>(null);
  const time = cursor === null ? end : Math.max(start, Math.min(cursor, end));
  // Snap sloping segments to a recorded rate. The final flat segment is valid through now.
  const index = points.findIndex((p, i) => i === points.length - 1 || time <= (p.at + points[i + 1].at) / 2);
  const point = points[index];
  const at = index === points.length - 1 ? Math.max(time, point.at) : point.at;
  const value = point.value;
  const last = points[points.length - 1];
  const dotSize = "clamp(5px, " + 85 / points.length + "%, 8px)";
  const flat = low === high;
  const percent = change.toLocaleString("ru-RU", { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const readout = number(value) + " ф. · " + stamp(at);
  function inspect(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setCursor(Math.round(start + (end - start) * (e.clientX - rect.left) / rect.width));
  }
  return <div className="rate-chart">
    <div className="rate-readout">
      <div><b>{number(value)} ф.</b> {cursor === null ? "сейчас" : stamp(at)}</div>
      <strong className={change > 0 ? "up" : change < 0 ? "down" : ""}>{flat ? "Без изменений" : percent}</strong>
    </div>
    <div className="rate-plot" role="slider" tabIndex={0} aria-label={"Курс " + sources[source]}
      aria-valuemin={start} aria-valuemax={end} aria-valuenow={at} aria-valuetext={readout}
      onKeyDown={e => {
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") setCursor(at > point.at ? point.at : points[Math.max(0, index - 1)].at);
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") setCursor(points[index + 1]?.at ?? null);
        else if (e.key === "Home") setCursor(start);
        else if (e.key === "End" || e.key === "Escape") setCursor(null);
        else return;
        e.preventDefault();
      }}
      onPointerMove={inspect} onPointerDown={inspect}
      onPointerLeave={e => { if (e.pointerType === "mouse") setCursor(null); }} onBlur={() => setCursor(null)}>
      {(flat ? [low] : [high, (high + low) / 2, low]).map(tick =>
        <span key={tick} className="rate-grid" style={{ top: y(tick) + "%" }}>{number(tick)}</span>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={line} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none"/>
      </svg>
      {points.map(p => <span key={p.at} className="rate-dot" aria-hidden="true"
        style={{ left: x(p.at) + "%", top: y(p.value) + "%", width: dotSize }}/>)}
      {last.at < end && <span className="rate-dot" aria-hidden="true"
        style={{ left: "100%", top: y(last.value) + "%", width: dotSize }}/>}
      {cursor !== null && <span className="rate-marker" style={{ left: x(at) + "%" }}>
        <span style={{ top: y(value) + "%" }}/>
      </span>}
    </div>
    <div className="rate-dates"><span>{stamp(start)}</span><span>{stamp(end)}</span></div>
  </div>;
}
