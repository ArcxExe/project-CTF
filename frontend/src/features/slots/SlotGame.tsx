import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Info, Minus, Plus, RefreshCw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Modal } from "@/shared/ui/Modal/Modal";
import { ApiError } from "@/shared/api/client";
import { sourceLabel, score } from "@/features/blackjack/History";
import { OverflowPicker } from "@/features/blackjack/OverflowPicker";
import { Fruit, SymbolDefs } from "./Symbols";
import { SlotHistory } from "./SlotHistory";
import { LinePreview, Payline, winningPath } from "./Payline";
import { icons, names, slots, message, bonusKeys, specials, type Icon, type State, type Result } from "./api";
import { useSlotSound, reelStopMs, spinMs } from "./useSlotSound";
import { prizeOf } from "./winSequence";
import { WinShow } from "./WinShow";
import { ClosedSign } from "./ClosedSign";
import "./slots.css";

const preview: Icon[] = [
  "SEVEN","PLUM","CHERRY", "ORANGE","GRAPES","LEMON", "STAR","SEVEN","ORANGE",
  "CHERRY","LEMON","MELON", "MELON","GRAPES","PLUM",
];
const format = (n: number) => n.toLocaleString("ru-RU", {maximumFractionDigits:2});

function Reels({result, lines, rolling, previous=preview}: {result?: Result; lines: string[]; rolling: boolean; previous?:Icon[]}) {
  const cells = result?.draw.cells ?? preview;
  const path = result && !rolling ? winningPath(result.draw,lines) : "";
  return <div className={"slot-reels" + (rolling ? " rolling" : "")} aria-label="Барабаны" aria-busy={rolling}>
      {[0,1,2,3,4].map(col => <div className="slot-reel" key={col} style={{"--stop":reelStopMs(col)+"ms"} as CSSProperties}>
        <div className="slot-strip">
          {cells.slice(col*3,col*3+3).map((icon,row) =>
            <div key={row} className={path[col] === String(row) || (!rolling && result?.draw.highlights?.includes(col*3+row))
              ? "hit" : ""}><Fruit icon={icon}/></div>)}
          {rolling && Array.from({length:12},(_,i) => <div key={"extra"+i} aria-hidden="true">
            <Fruit icon={i>=9 ? previous[col*3+i-9] : icons[(i+col*3)%icons.length]}/>
          </div>)}
        </div>
      </div>)}
      {path && <Payline path={path}/>}
  </div>;
}

function Paytable({state,close}: {state: State; close: () => void}) {
  return <Modal open title="Комбинации и выплаты" onClose={close} size="lg">
    <p className="mb-4 text-sm">За вращение оплачивается только самая дорогая комбинация. При равной выплате выигрывает бонус.
      Выплата включает ставку. Без комбинации ставка сгорает.</p>
    <h3 className="mb-2 font-semibold">Бонусы по всему полю</h3>
    <div className="divide-y divide-border rounded-md border border-border px-3">
      {bonusKeys.map(key => <div key={key} className="flex items-center gap-3 py-2 text-sm">
        <span className="w-9 shrink-0"><Fruit icon={specials[key].icon}/></span>
        <div className="flex-1"><strong>{specials[key].title}</strong>
          <p className="text-xs text-muted-foreground">{specials[key].rule}</p></div>
        <strong className="text-base text-primary">{state.bonuses[key]}×</strong>
      </div>)}
    </div>
    <h3 className="mb-1 mt-5 font-semibold">Линейные комбинации</h3>
    <p className="mb-3 text-sm">Соберите от трёх одинаковых символов подряд по линии, начиная с первого барабана слева.
      Если линии начинаются с одних и тех же трёх клеток, засчитывается самое длинное совпадение.</p>
    <table className="w-full text-center text-sm tabular-nums">
      <thead><tr><th className="text-left">Символ</th>{[3,4,5].map(n => <th key={n}>{n} подряд</th>)}</tr></thead>
      <tbody>{icons.map(icon => <tr key={icon} className="border-t border-border">
        <th className="flex items-center gap-2 py-1 text-left font-medium"><span className="w-8"><Fruit icon={icon}/></span>{names[icon]}</th>
        {state.payouts[icon].map((n,i) => <td key={i} className="font-semibold">{n}×</td>)}
      </tr>)}</tbody>
    </table>
    <h3 className="mb-2 mt-5 font-semibold">Линии выплат</h3>
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">{state.lines.map((line,i) =>
      <div key={line} className="flex items-center justify-center gap-1 rounded-md bg-muted p-1 text-xs">
        {i+1}<LinePreview path={line}/>
      </div>)}</div>
  </Modal>;
}

function choices({balances,limits}: State) {
  return [
    {source:"CTF" as const,slot:null,current:balances.ctf},
    ...balances.labs.map(l => ({...l, source:"LAB" as const})),
    ...balances.kts.filter(k => k.max > 0).map(k => ({...k, source:"KT" as const})),
  ].filter(o => limits[o.source].enabled).map(o => ({
    ...o, label:sourceLabel(o), min:limits[o.source].min, max:Math.min(o.current,limits[o.source].max),
  }));
}

export function SlotGame() {
  const [state,setState] = useState<State>();
  const [landing,setLanding] = useState<Result>();
  const [show,setShow] = useState<State>();
  const rolling = !!landing;
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [needsRefresh,setNeedsRefresh] = useState(false);
  const [info,setInfo] = useState(false);
  const [selected,setSelected] = useState("");
  const [stake,setStake] = useState<string>();
  const pending = useRef(false);
  const sound = useSlotSound();

  function receive(next: State) {
    setState(next);
    setNeedsRefresh(false);
    // Pick an initial source only once. Never move an existing wager to a different balance.
    if (!selected) {
      const available = choices(next);
      setSelected((available.find(o=>o.max>=o.min) ?? available[0])?.label ?? "");
    }
  }

  async function update(request: () => Promise<State>, spin = false) {
    if (pending.current || show) return;
    pending.current = true;
    setBusy(true);
    setError("");
    if (spin) sound.start();
    try {
      const next = await request();
      if (spin && next.history[0]) {
        const result = next.history[0];
        if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
          setLanding(result);
          sound.roll();
          await new Promise(resolve => window.setTimeout(resolve, spinMs));
        }
        if (result.draw.multiplier > 10) {
          setShow(next);
          return;
        }
        sound.result(result.draw.multiplier, !!result.draw.bonus);
      }
      receive(next);
    } catch(e) {
      if (request===slots.state || (e instanceof ApiError && (e.status===401 || e.status===403))) {
        setNeedsRefresh(true);
        setError(message(e));
        return;
      }
      // The latest round could belong to another tab. Only a direct spin response confirms a win.
      try {
        const latest = await slots.state();
        receive(latest);
        const rejected = e instanceof ApiError && e.status>=400 && e.status<500;
        setError(spin && !rejected
          ? "Ответ на ставку не получен. Баланс и история обновлены. Проверьте последнее вращение."
          : message(e));
      } catch {
        setNeedsRefresh(true);
        setError("Нет связи с сервером. Нажмите «Обновить» и проверьте историю перед следующей ставкой.");
      }
    } finally {
      pending.current = false;
      setLanding(undefined);
      setBusy(false);
    }
  }
  useEffect(() => { void update(slots.state); }, []);
  const locked = busy || !!show;
  const refresh = <Button variant="secondary" size="sm" disabled={locked} onClick={() => update(slots.state)}>
    <RefreshCw size={15}/>Обновить</Button>;
  if (!state) return <div className="flex items-center gap-3">{error || "Загрузка слотов…"}{error && refresh}</div>;
  const {overflow,history,balances,blocked,enabled,lines,revision,lastRoundId} = state;
  const last = history[0];
  const options = choices(state);
  const option = options.find(o => o.label === selected);
  const input = option ? stake ?? String(option.min) : "";
  const amount = Number(input);
  const step = option?.source === "CTF" ? 1 : 0.01;
  const unavailable = locked || needsRefresh || !enabled || !!blocked || !!overflow || !option || option.max < option.min;
  const invalid = unavailable || !option || amount < option.min || amount > option.max || !Number.isFinite(amount)
    || amount !== +amount.toFixed(step===1 ? 0 : 2);
  function spin() {
    if (invalid || !option) return;
    void update(() => slots.spin({source:option.source,slot:option.slot,stake:amount,revision,previousRoundId:lastRoundId}), true);
  }
  async function clearHistory() {
    if (pending.current || show) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { receive(await slots.clearHistory()); }
    finally { pending.current = false; setBusy(false); }
  }
  function adjust(n: number) {
    if (!option) return;
    setStake(String(Math.min(option.max,Math.max(option.min,+n.toFixed(step===1?0:2)))));
  }
  const combination = last?.draw.bonus ? specials[last.draw.bonus].title
    : last?.draw.line != null ? "Линия " + (last.draw.line + 1) : "";
  const outcome = !last ? "Выберите ставку и крутите барабаны" : !last.draw.multiplier
    ? "Без комбинации · " + score(-last.stake) + " б."
    : combination + " · " + last.draw.multiplier + "× · " + score(+(last.stake*(last.draw.multiplier-1)).toFixed(2)) + " б.";
  return <div className="space-y-5">
    <SymbolDefs/>
    <section className="slot-machine" aria-label="CTF Slots">
      <div className="slot-cabinet">
        <div className="slot-marquee"><i/><h1>CTF SLOTS</h1><i/>
          <button type="button" className="slot-sound" aria-pressed={!sound.muted} onClick={sound.toggle}
            aria-label={sound.muted ? "Включить звук" : "Выключить звук"}>
            {sound.muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}
            <span>{sound.muted ? "Без звука" : "Звук"}</span>
          </button>
        </div>
        <div className="slot-frame">
          {enabled ? <Reels result={landing ?? show?.history[0] ?? last} lines={lines} rolling={rolling} previous={last?.draw.cells}/>
            : <ClosedSign/>}
          {show && <WinShow prize={prizeOf(show.history[0])} levels={show.levels} sound={sound}
            onDone={()=>{receive(show); setShow(undefined);}}/>}
        </div>
        <div className="slot-status" role="status">
          {show ? "Выигрыш · " + sourceLabel(show.history[0]) : rolling ? "Барабаны вращаются…" : !enabled ? "Ставки закрыты" : blocked ||
            (busy ? "Обновляем…" : outcome)}
        </div>
        <div className="slot-controls">
          <button type="button" disabled={locked} className="slot-info" onClick={() => setInfo(true)}><Info size={22}/>Выплаты</button>
          <label className="slot-wallet">Баланс
            <select aria-label="Источник баллов" disabled={locked || !!overflow} value={option?.label ?? ""}
              onChange={e => { setSelected(e.target.value); setStake(undefined); }}>
              {!option && <option disabled value="">Выберите источник</option>}
              {options.map(o => <option key={o.label} value={o.label}>{o.label} · {format(o.current)} б.</option>)}
            </select>
          </label>
          <fieldset className="slot-bet" disabled={busy || unavailable}>
            <button aria-label="Уменьшить ставку" disabled={!option || amount <= option.min} onClick={() => adjust(amount-1)}><Minus size={18}/></button>
            <label>Ставка<input type="number" required aria-label="Ставка" min={option?.min} max={option?.max} step={step}
              value={input} onChange={e => setStake(e.target.value)}/></label>
            <button aria-label="Увеличить ставку" disabled={!option || amount >= option.max} onClick={() => adjust(amount+1)}><Plus size={18}/></button>
            <button aria-label="Максимальная ставка" onClick={() => option && adjust(option.max)}>MAX</button>
          </fieldset>
          <button type="button" className="slot-spin" disabled={busy || invalid} onClick={spin}>
            <RotateCw aria-hidden="true"/>Крутить
          </button>
        </div>
      </div>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{enabled && !overflow && (!option ? "Источник баллов недоступен. Выберите другой."
        : option.max < option.min ? "Недостаточно баллов. Выберите другой источник."
        : "Ставка от " + format(option.min) + " до " + format(option.max) + " б. · Без комбинации ставка сгорает.")}</span>
      {refresh}
    </div>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {info && <Paytable state={state} close={() => setInfo(false)}/>}
    {overflow && !rolling && <Card className="space-y-3">
      <OverflowPicker overflow={overflow} balances={balances} ctfCarry={state.ctfCarry} busy={busy} error={error}
        onTransfer={target => update(() => slots.transfer(overflow,target))}/>
    </Card>}
    <SlotHistory rows={history} busy={locked || needsRefresh} onClear={clearHistory}/>
  </div>;
}
