import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, Rocket, Timer } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { OverflowPicker } from "@/features/blackjack/OverflowPicker";
import { sourceLabel } from "@/features/blackjack/History";
import { useFlightSound } from "./useFlightSound";
import { crash, message, multiple, beyondCap, type State, type Flight } from "./api";
import { FlightScene } from "./FlightScene";
import { CrashHistory } from "./CrashHistory";

function choices({balances,settings:{rules}}: State) {
  return [
    {source:"CTF" as const,slot:null,current:balances.ctf},
    ...balances.labs.map(l => ({...l, source:"LAB" as const})),
    ...balances.kts.filter(k => k.max > 0).map(k => ({...k, source:"KT" as const})),
  ].filter(o => rules.limits[o.source].enabled).map(o => {
    const limit = rules.limits[o.source];
    return {...o, label:sourceLabel(o), min:limit.min, max:Math.min(o.current,limit.max)};
  });
}

const points = (n:number) => n.toLocaleString("ru-RU") + " б.";

function CashoutButton({flight,minimum,offset,busy,onClick}: {
  flight: Flight; minimum:number; offset:number; busy:boolean; onClick:()=>void;
}) {
  const unlock = Date.parse(flight.createdAt) + Math.ceil(Math.log2(minimum) * flight.seconds * 1000);
  const [now,setNow] = useState(Date.now);
  const waiting = now + offset < unlock;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1,unlock - Date.now() - offset));
    return () => clearTimeout(timer);
  },[waiting,unlock,offset,now]);
  const disabled = busy || waiting;
  return <button type="button" className="flex min-h-16 w-full touch-manipulation items-center justify-center gap-2 rounded-md bg-emerald-600 px-2 text-lg font-bold text-white shadow-lg hover:bg-emerald-700 disabled:bg-slate-600"
    disabled={disabled}
    onPointerDown={event => {
      if (!disabled && event.button === 0 && event.isPrimary !== false) onClick();
    }}
    onClick={event => {
      // Keyboard and assistive clicks have no preceding pointer press.
      if (!disabled && (event.detail === 0 || !window.PointerEvent)) onClick();
    }}>
    <ArrowDownToLine size={22}/>{busy ? "Проверяем результат…" : waiting ? "Вывод с " + multiple(minimum) : "Забрать выигрыш"}
  </button>;
}

export function CrashGame() {
  const [state,setState] = useState<State>();
  const [offset,setOffset] = useState(0);
  const [resultId,setResultId] = useState<string>();
  const [settling,setSettling] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [connectionError,setConnectionError] = useState("");
  const [selected,setSelected] = useState("");
  const [input,setInput] = useState<string>();
  const [automatic,setAutomatic] = useState(false);
  const [autoInput,setAuto] = useState<string>();
  const serial = useRef(0);
  const board = useRef<HTMLDivElement>(null);
  const flight = state?.current;
  const sound = useFlightSound(settling ? undefined : flight?.id);
  const available = state?.quota?.availableAt;
  useEffect(() => {
    if (!available || busy) return;
    const timer = setTimeout(() => void update(crash.state), Math.max(1000, Date.parse(available) - Date.now() - offset + 100));
    return () => clearTimeout(timer);
  },[available,offset,busy]);

  useEffect(() => {
    if (flight) setSelected(sourceLabel(flight));
    if (flight && window.innerWidth < 1024) board.current?.scrollIntoView?.({block:"start"});
  }, [flight]);

  function applyState(next: State, play: boolean) {
    setSettling(false);
    setOffset(next.serverTime - Date.now());
    setState(prev => next.current && prev?.current?.id === next.current.id && prev.serverTime > next.serverTime
      ? {...next,serverTime:prev.serverTime} : next);
    if (!play || next.current) return;
    // Another tab may have played again. A rejected launch may leave the old result first.
    const completed = flight ? next.history.find(row => row.flight.id === flight.id) : next.history[0];
    if (!completed || completed.flight.id === state?.history[0]?.flight.id) return;
    setResultId(completed.flight.id);
    setError("");
    sound.result(completed.outcome === "CRASH");
  }

  // A slow poll or a response from a previous request must never overwrite a cashout.
  async function update(load: () => Promise<State>, play = false) {
    const id = ++serial.current;
    setBusy(true);
    setError("");
    setConnectionError("");
    try {
      const next = await load();
      if (id !== serial.current) return;
      applyState(next,play);
    } catch (e) {
      if (id !== serial.current) return;
      setError(flight && play ? "Вывод не подтверждён. Проверяем состояние полёта…" : message(e));
      // The request may have succeeded even if the browser lost the response.
      if (load !== crash.state) {
        try {
          const next = await crash.state();
          if (id !== serial.current) return;
          applyState(next,play);
          if (flight && play && next.current)
            setError(next.current.id === flight.id ? "Вывод не подтверждён. Полёт продолжается, можно повторить попытку." : "");
        } catch {
          if (id === serial.current && flight && play)
            setError("Вывод не подтверждён. Не удалось проверить состояние полёта.");
        }
      }
    } finally { if (id === serial.current) setBusy(false); }
  }

  useEffect(() => { void update(crash.state); return () => { serial.current++; }; }, []);
  useEffect(() => {
    if (!flight || busy) return;
    let stopped = false;
    let ended = false;
    let timer: number;
    const version = serial.current;
    const end = Date.parse(flight.createdAt) + Math.ceil(Math.log2(flight.autoAt ?? beyondCap(flight.cap)) * flight.seconds * 1000);
    const interval = 160;
    async function poll() {
      if (!flight) return;
      let delay = interval;
      try {
        if (!ended) {
          const pulse = await crash.pulse(flight.id);
          if (stopped || version !== serial.current) return;
          ended = pulse.ended;
          if (!ended) {
            setState(prev => prev?.current?.id === flight.id && pulse.serverTime > prev.serverTime
              ? {...prev,serverTime:pulse.serverTime} : prev);
            delay = Math.min(interval, Math.max(10, end - pulse.serverTime));
          }
        }
        if (ended) {
          setSettling(true);
          const next = await crash.state();
          if (stopped || version !== serial.current) return;
          setConnectionError("");
          setError("");
          applyState(next,true);
          return;
        }
        setConnectionError("");
      } catch {
        if (stopped || version !== serial.current) return;
        setConnectionError(ended ? "Полёт завершён. Восстанавливаем связь для получения результата…"
          : "Нет связи. Восстанавливаем соединение с сервером…");
        delay = 500;
      }
      timer = window.setTimeout(poll, delay);
    }
    timer = window.setTimeout(poll, interval);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [flight,busy]);

  if (!state) return error ? <div role="alert">{error} <Button onClick={() => update(crash.state)}>Повторить</Button></div> : <p>Загрузка полётов…</p>;
  const {settings:{rules,version},history,overflow,balances,current} = state;
  const minimum = rules.minCashout ?? 1;
  const auto = autoInput ?? String(Math.min(rules.cap,Math.max(2,minimum)));
  const carry = history[0]?.ctfCarry ?? 0;
  const options = choices(state);
  const option = selected ? options.find(o => o.label === selected) : options.find(o => o.max >= o.min) ?? options[0];
  const stake = input ?? String(option?.min ?? 0);
  const problem = !rules.enabled ? "Полёты отключены преподавателем" : state.blocked ||
    (available ? "Следующий запуск " + new Date(available).toLocaleString("ru-RU") : "") ||
    (!option ? "Выберите источник баллов" : option.max < option.min ? "Недостаточно баллов для минимальной ставки" : "");
  function start() {
    if (busy || !option || problem || current || overflow) return;
    sound.start();
    setResultId(undefined);
    setSelected(option.label);
    void update(() => crash.launch({source:option.source,slot:option.slot,stake:Number(stake),
      autoAt:automatic ? Number(auto) : null,previousRoundId:history[0]?.flight.id ?? null,revision:version}),true);
  }
  return <div className="space-y-5">
    <PageHeader title="Додеп / Ракета" subtitle="Множитель растёт с момента запуска. Заберите выигрыш до аварии, иначе потеряете ставку."/>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_350px]">
      <div ref={board} className="min-w-0 scroll-mt-20 rounded-[20px] bg-[#110e2b] p-2 shadow-soft">
        <div className="mb-2 flex h-8 items-center gap-2 overflow-hidden whitespace-nowrap px-2 text-xs text-violet-200">
          <Timer size={15} className="shrink-0"/> Полёты
          {history.length ? history.slice(0,12).map(r => <span key={r.flight.id}
            className={"rounded-lg px-2.5 py-1 font-semibold tabular-nums "+(r.outcome === "CRASH" ? "bg-rose-400/15 text-rose-300" : "bg-violet-400/20 text-violet-200")}>{multiple(r.multiplier)}</span>)
            : <span className="opacity-70">Здесь появятся ваши множители</span>}
        </div>
        <div className="h-[calc(100%-40px)]">
          <FlightScene key={current?.id} flight={current} serverTime={state.serverTime} settling={settling}
            result={history.find(row => row.flight.id === resultId)} sound={sound}/>
        </div>
      </div>
      <Card className="flex flex-col gap-4 lg:min-h-[445px]">
        {overflow ? <OverflowPicker overflow={overflow} balances={balances} busy={busy} error={error} ctfCarry={carry}
          onTransfer={target => update(() => crash.transfer(overflow,target))}/> : <>
          {current ? <>
            <CashoutButton key={current.id} flight={current} minimum={minimum} offset={offset} busy={busy || settling}
              onClick={() => update(() => crash.cashout(current.id),true)}/>
            <dl className="space-y-3 text-sm">
              {[["Ставка",sourceLabel(current)+" · "+points(current.stake)],
                ["Автовывод",current.autoAt == null ? "Выключен" : multiple(current.autoAt)]].map(([key,val]) =>
                <div key={key} className="flex justify-between"><dt className="text-muted-foreground">{key}</dt><dd className="font-semibold">{val}</dd></div>)}
            </dl>
            <p className="text-sm text-muted-foreground">Запрос должен поступить на сервер до аварии. Из-за задержки сети множитель на экране может отставать. Если закрыть страницу, полёт продолжится.</p>
          </> : <form onSubmit={e => {e.preventDefault();start();}}>
            <fieldset disabled={busy} className="min-w-0 space-y-3">
              <label className="block space-y-1 text-sm font-medium"><span>Источник баллов</span>
                <select className="ui-input" value={option?.label ?? ""} onChange={e => {setSelected(e.target.value);setInput(undefined);}}>
                  {!option && <option value="" disabled>Выберите источник баллов</option>}
                  {options.map(o => <option key={o.label} value={o.label}>{o.label} · {points(o.current)}</option>)}
                </select>
              </label>
              <div className="space-y-1">
                <label htmlFor="flight-bet" className="flex justify-between text-sm font-medium">Ставка
                  {option && <span className="text-xs text-muted-foreground">от {option.min} до {rules.limits[option.source].max} б.</span>}</label>
                <input className="ui-input text-lg font-semibold" id="flight-bet" type="number" inputMode="decimal" required
                  min={option?.min} max={option?.max} step={option?.source === "CTF" ? 1 : 0.01} value={stake}
                  onChange={e => setInput(e.target.value)}/>
              </div>
              {option && <div className="grid grid-cols-4 gap-2">
                {["Мин","½","×2","Макс"].map((label,i) => <Button key={label} type="button" size="sm" variant="secondary"
                  disabled={option.max < option.min} onClick={() => {
                    const n = [option.min,+stake/2,+stake*2,option.max][i];
                    setInput(String(Math.max(option.min,Math.min(option.max,+n.toFixed(option.source==="CTF"?0:2)))));
                  }}>{label}</Button>)}
              </div>}
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={automatic} onChange={e => setAutomatic(e.target.checked)} className="h-4 w-4 accent-primary"/>Автовывод</label>
                <div className="flex items-center gap-1">
                  <input className="ui-input max-w-24" type="number" inputMode="decimal" aria-label="Множитель автовывода"
                    disabled={!automatic} required min={minimum} step={0.01} max={rules.cap} value={auto} onChange={e => setAuto(e.target.value)}/>×
                </div>
              </div>
              <button type="submit" disabled={!!problem} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-md bg-gradient-to-r from-violet-700 to-indigo-600 font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
                <Rocket size={19}/>{busy ? "Подождите…" : "Запустить · " + points(+stake)}
              </button>
              {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
            </fieldset>
          </form>}
        </>}
        {(connectionError || error) && !overflow && <p role="alert" className="text-sm text-danger">{connectionError || error}</p>}
      </Card>
    </div>
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">Как рассчитывается выигрыш</summary>
      <p className="mt-2">Чистый выигрыш равен ставке, умноженной на прирост множителя. Например, при ставке 10 и выводе на 1,50× вы получите 5 дополнительных баллов. Прибыль округляется вниз до целого для CTF и до сотых для ЛР и КТ. Остаток можно перенести на другие работы.</p>
      <p className="mt-2">Преподаватель задаёт вероятность аварии и границы вывода. При превышении верхней границы полёт заканчивается аварией. Если не успеть забрать выигрыш до аварии, ставка сгорает. Потеря баллов может повлиять на зачёт.</p>
    </details>
    <CrashHistory rows={history} busy={busy}/>
  </div>;
}
