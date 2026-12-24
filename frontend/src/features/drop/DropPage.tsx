import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Box as BoxIcon, ChevronRight, History, Layers, Volume2, VolumeX } from "lucide-react";
import { Modal } from "@/shared/ui/Modal/Modal";
import { color, Crate } from "./Crate";
import { contents, details, drop, errorText, format, label, sources, type Funding, type Item, type Box, type Result, type State, type Win } from "./api";
import { classifyDropOutcome, isDropMuted, playDropSound, preloadDropAudio, setDropMuted, startDropReelAudio, unlockDropAudio } from "./dropAudio";
import { LiveFeed } from "./LiveFeed";
import { BalanceButton, Breakdown, receipt, usePayment, WorkPicker } from "./Payment";
import {Emblem, positive} from "./RewardIcon";
import "./drop.css";

const back = "/participant/lottery";
const QUICK_CONFIRM_KEY = "drop_quick_confirm";
function readQuickConfirm(): boolean {
  try { return window.localStorage.getItem(QUICK_CONFIRM_KEY) === "true"; }
  catch { return false; }
}
function writeQuickConfirm(enabled: boolean): void {
  try { window.localStorage.setItem(QUICK_CONFIRM_KEY, enabled ? "true" : "false"); }
  catch { /* ignore storage errors */ }
}
type Balances = NonNullable<State["balances"]>;
const price = (b:Pick<Box,"price"|"source">) => format(b.price)+" б. "+sources[b.source];

function Catalog({boxes,select}:{boxes:Box[];select:(box:Box)=>void}) {
  const [source,filter] = useState<Box["source"]>();
  const visible = boxes.filter(b=>!source || source===b.source);
  return <>
    <div className="drop-heading">
      <h1>Кейсы <span>{visible.length}</span></h1>
      <div className="drop-filter" aria-label="Вид баллов">
        <button aria-pressed={!source} onClick={()=>filter(undefined)}>Все</button>
        {(Object.keys(sources) as Box["source"][]).map(key=>
          <button key={key} aria-pressed={source===key} onClick={()=>filter(key)}>{sources[key]}</button>)}
      </div>
    </div>
    {visible.length ? <div className="drop-grid">
      {visible.map(b=><button className="drop-box" key={b.id} style={color(b.theme)} onClick={()=>select(b)}>
        <span className="drop-count"><Layers size={14}/>{contents(b).length}</span>
        <Crate theme={b.theme} appearance={b.appearance}/>
        <strong>{b.title}</strong>
        <span className="drop-price">{price(b)} <ChevronRight size={17}/></span>
      </button>)}
    </div> : <p className="drop-empty">{source ? "Нет кейсов за эти баллы" : "Преподаватель пока не опубликовал кейсы"}</p>}
  </>;
}

function CaseView({box,balances,blocked,busy,open,close}:{
  box:Box; balances:Balances; blocked:string|null; busy:boolean; open:(funding:Funding[]|undefined,count:number)=>void; close:()=>void;
}) {
  const [confirm,ask] = useState(false);
  const [count,quantity] = useState(1);
  const payment = usePayment(balances,box,count);
  const {cost,funds,funding} = payment;
  const items = contents(box);
  const canPay = funds>=cost && !blocked;
  const exam = items.some(p=>p.prize.startsWith("EXAM"));
  const losses = items.filter(p=>!positive(p.prize));
  return <section style={color(box.theme)}>
    <button className="drop-back" onClick={close} disabled={busy}><ArrowLeft size={17}/>Все кейсы</button>
    <div className="drop-stage">
      <Crate theme={box.theme} appearance={box.appearance}/>
      <div className="drop-info">
        <h1>{box.title}</h1>
        <div className="drop-count-title"><span>Количество кейсов</span><b>{format(cost)} б. {sources[box.source]}</b></div>
        <div className="drop-quantity" role="group" aria-label="Количество кейсов">
          {[1,2,3,4,5,6].map(n=><button key={n} aria-pressed={count===n} disabled={busy}
            onClick={()=>quantity(n)}>×{n}</button>)}
        </div>
        {box.source==="CTF" ? <span>Доступно {format(funds)} б. CTF</span> :
          <WorkPicker payment={payment} busy={busy}/>}
        {(blocked || payment.total<cost) && <span className="drop-warning">{blocked || "Недостаточно баллов"}</span>}
        {!!losses.length && <p className="drop-warning">Возможна потеря баллов. Проверьте список исходов ниже.</p>}
        <button className="drop-action" disabled={!canPay || busy} onClick={()=>ask(true)}>
          {busy ? "Открываем…" : "Открыть за "+format(cost)+" б. "+sources[box.source]}<ArrowRight size={19}/>
        </button>
        {exam && <p>{box.replaceGrade ? "Выпавшая оценка заменит текущую, даже если она ниже." : "Сохранится лучшая оценка за экзамен."}</p>}
        {items.some(p=>p.prize.endsWith("_MAX")) && <p>Работу для зачёта вы выберете после открытия. Если все работы уже зачтены на максимум, дополнительных баллов не будет.</p>}
        {items.some(p=>p.amount && !p.prize.endsWith("CTF")) && <p>Баллы ЛР и КТ можно распределить между работами в пределах их баланса и максимума.</p>}
      </div>
    </div>
    <h2>Содержимое кейса</h2>
    <div className="drop-items">
      {items.map((item,i)=><div key={i}><Emblem item={item}/><b>{label(item)}</b><small>{format(item.weight/100)}%</small></div>)}
    </div>
    {confirm && <Modal open title={count===1?"Открыть кейс?":"Открыть серию?"} onClose={()=>ask(false)}>
      <div className="drop-confirm">
        <b>{box.title} ×{count} · −{format(cost)} б. {sources[box.source]}</b>
        <Breakdown payment={payment} source={box.source}/>
        {!!losses.length && <p className="drop-warning">Возможные потери за один кейс — {losses.map(p=>label(p)).join(", ")}.</p>}
        {count>1 && <p>Каждый предмет может выпасть несколько раз. Сначала применятся автоматические результаты, затем вы выберете работы по очереди.</p>}
        {exam && box.replaceGrade && <p className="drop-warning">Оценка за экзамен может снизиться.</p>}
        <button className="drop-action" style={color(box.theme)} disabled={!canPay || busy}
          onClick={()=>{unlockDropAudio();ask(false);open(funding,count);}}>Подтвердить открытие</button>
      </div>
    </Modal>}
  </section>;
}

function Choice({result,balances,busy,quickConfirm,onToggleQuickConfirm,choose}:{
  result:Result;balances:Balances;busy:boolean;quickConfirm:boolean;onToggleQuickConfirm:()=>void;choose:(slot:number)=>void;
}) {
  const maximum = result.prize.endsWith("_MAX");
  const adding = result.prize.startsWith("ADD_");
  const left = Math.round(((result.amount??0)-result.gained-result.lost)*100)/100;
  const works = result.prize.includes("LAB") ? balances.labs : balances.kts;
  const [chosen,pick] = useState<number>();
  const options = works.map(w=>{
    const max = "accepted" in w ? w.max : Math.min(100,w.max);
    const available = maximum || adding ? w.current<max || (maximum && "accepted" in w && !w.accepted) : w.current>0;
    const next = adding ? Math.min(max,w.current+left) : Math.max(0,w.current-left);
    return {...w,available,next:result.amount ? next : maximum ? max : 0};
  });
  const available = options.filter(w=>w.available);
  const selected = available.find(w=>w.slot===chosen);
  function handleOptionClick(slot:number) {
    if (busy) return;
    if (quickConfirm && selected?.slot===slot) {
      choose(slot);
      return;
    }
    pick(slot);
  }
  return <section className="drop-result" style={color(result.theme)}>
    <Emblem item={result}/><h1>{label(result)}</h1>
    {result.amount!=null && <p>{details(result)}</p>}
    {available.length ? <>
      <p>{quickConfirm ? "Нажмите на работу дважды, чтобы сразу подтвердить выбор. После подтверждения изменить выбор нельзя." : "Выберите работу. После подтверждения изменить выбор нельзя."}</p>
      <label className="drop-quick-toggle">
        <input type="checkbox" checked={quickConfirm} disabled={busy} onChange={onToggleQuickConfirm}/>
        <span>Быстрый выбор двойным нажатием</span>
      </label>
      <div className="drop-options">{options.map(w=><button key={w.slot} disabled={busy || !w.available}
        aria-pressed={selected?.slot===w.slot} onClick={()=>handleOptionClick(w.slot)}>
        <b>{w.label}</b><span>{format(w.current)}{w.available && " → "+format(w.next)} б.</span>
        {quickConfirm && selected?.slot===w.slot && <small className="drop-option-hint">Нажмите ещё раз для подтверждения</small>}
      </button>)}</div>
      <button className="drop-action" disabled={busy || !selected} onClick={()=>selected && choose(selected.slot)}>
        {selected ? (maximum ? "Зачесть " : result.amount ? (adding ? "Начислить на " : "Списать с ") : "Обнулить ")+selected.label : "Подтвердить выбор"}
      </button>
    </> : <button className="drop-action" disabled={busy} onClick={()=>choose(0)}>Нет доступных работ · Завершить</button>}
  </section>;
}

function Reel({box,rows,finish}:{box:Box;rows:Result[];finish:()=>void}) {
  const items = contents(box);
  const done = useRef(false);
  const stopAudio = useRef<(()=>void)|null>(null);
  const totalDurationMs = Math.round((2.8 + (rows.length - 1) * 0.11) * 1000);
  useEffect(()=>{
    const stop = startDropReelAudio(totalDurationMs, rows.length > 1);
    stopAudio.current = stop;
    return ()=>{stop(); stopAudio.current = null;};
  },[totalDurationMs, rows.length]);
  function complete() {
    if (done.current) return;
    done.current = true;
    stopAudio.current?.();
    stopAudio.current = null;
    playDropSound(classifyDropOutcome(rows));
    finish();
  }
  return <div className="drop-result" style={color(box.theme)}>
    <h1>{box.title} ×{rows.length}</h1>
    <div className={"drop-rolls "+(rows.length===1?"single":"multi")} aria-hidden="true">
      {rows.map((row,index)=><div className="drop-reel" key={row.id}>
        <div onAnimationEnd={index===rows.length-1 ? complete : undefined}
          style={{animationDuration:(2.8+index*.11)+"s"}}>
          {Array.from({length:27},(_,i)=>{
            const item:Item = i===22 ? row : items[(i+index)%items.length];
            return <div key={i}><Emblem item={item}/><b>{label(item,true)}</b></div>;
          })}
        </div>
      </div>)}
    </div>
    <button className="drop-back" onClick={complete}>Пропустить анимацию</button>
  </div>;
}

function Summary({rows}:{rows:Result[]}) {
  return <div className="drop-summary">
    {rows.map(r=><div key={r.id}><Emblem item={r}/><div><b>{label(r)}</b><small>{details(r)}</small></div></div>)}
  </div>;
}

export default function DropPage() {
  const [state,set] = useState<State>();
  const [wins,feed] = useState<Win[] | null>(null);
  const [offline,pause] = useState(false);
  const [id,select] = useState<string>();
  const [rolling,roll] = useState<Box>();
  const [result,show] = useState<Result>();
  const [history,inspect] = useState(false);
  const [error,fail] = useState("");
  const [busy,wait] = useState(false);
  const [muted,setMuted] = useState(isDropMuted);
  const [quickConfirm,setQuickConfirm] = useState(readQuickConfirm);
  const locked = useRef(false);
  useEffect(()=>{preloadDropAudio();},[]);
  function toggleMute() {
    const next = !muted;
    setDropMuted(next);
    setMuted(next);
    if (!next) unlockDropAudio();
  }
  function toggleQuickConfirm() {
    const next = !quickConfirm;
    writeQuickConfirm(next);
    setQuickConfirm(next);
  }
  const revision = state?.config.revision;
  const latest = state?.history[0];
  const batch = latest?.batchId ? state!.history.filter(r=>r.batchId===latest.batchId).reverse() : latest ? [latest] : [];
  const pending = batch.find(r=>r.pending);
  useEffect(()=>{
    if (busy || rolling) return;
    let generation = 0;
    let timer:number;
    async function refresh(onReturn=false) {
      const current = ++generation;
      clearTimeout(timer);
      const stale = ()=>current!==generation || locked.current;
      async function reload() {
        const data = await drop.state();
        if (stale()) return;
        // Another tab can spend points or finish a choice without changing the catalog revision.
        if (data.config.revision!==revision || data.history[0]?.id!==latest?.id) {
          select(undefined);
          show(undefined);
        }
        set(data);
        fail("");
      }
      try {
        if (revision===undefined || onReturn) {
          await reload();
        } else {
          const live = await drop.feed();
          if (stale()) return;
          feed(live.wins);pause(false);
          if (state?.blocked || live.revision!==revision || live.enabled!==state?.config.enabled) {
            await reload();
          }
        }
      } catch(e) {
        if (!stale()) {pause(true);if (revision===undefined) fail(errorText(e));}
      } finally {
        if (!stale()) timer=window.setTimeout(refresh, document.visibilityState === "hidden" ? 8000 : 2000);
      }
    }
    const resume = ()=>{if(!locked.current)void refresh(true);};
    const onVisibility = ()=>{if(document.visibilityState === "visible" && !locked.current)void refresh(true);};
    window.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",onVisibility);
    void refresh();
    return ()=>{generation++;clearTimeout(timer);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",onVisibility);};
  },[revision,state?.config.enabled,state?.blocked,latest?.id,busy,rolling]);
  useEffect(()=>{
    if (document.documentElement.scrollTop>0) window.scrollTo(0,0);
  },[id,rolling,pending?.id]);
  useEffect(()=>{
    if (!rolling) return;
    const timer = window.setTimeout(()=>roll(undefined),3800);
    return ()=>clearTimeout(timer);
  },[rolling]);
  async function act(request:()=>Promise<State>,box?:Box) {
    if (locked.current) return;
    locked.current=true;wait(true);fail("");
    try {
      const next = await request();
      set(next);
      show(next.history[0]);
      if (box) {playDropSound("open"); roll(box);}
    } catch(e) {
      fail(errorText(e));
      try {set(await drop.state());select(undefined);} catch { /* keep the last confirmed state */ }
    } finally {locked.current=false;wait(false);}
  }
  if (state && !state.config.enabled && !pending) return <Navigate replace to={back}/>;
  const box = state?.config.cases.find(b=>b.id===id);
  const balances = state?.balances;
  return <main className="drop-page">
    <div className="drop-shell">
      <header>
        <Link to={back}><ArrowLeft size={17}/>Додеп</Link>
        <div className="drop-logo"><BoxIcon/><b>CTF<span>-drop</span></b></div>
        {balances && <BalanceButton balances={balances}/>}
        <button aria-label={muted ? "Включить звук" : "Выключить звук"} aria-pressed={muted} onClick={toggleMute}>
          {muted ? <VolumeX size={18}/> : <Volume2 size={18}/>}
        </button>
        <button aria-label="Мои открытия" disabled={!state || busy || !!rolling} onClick={()=>inspect(true)}>
          <History size={18}/><span>Мои открытия</span></button>
      </header>
      {state?.config.enabled && <LiveFeed wins={wins} offline={offline}/>}
      {error && <p className="drop-error" role="alert">{error}</p>}
      {!state || !balances ? <p className="drop-empty">{error ? "Повторяем подключение…" : "Загрузка…"}</p> :
        rolling && latest ? <Reel box={rolling} rows={batch} finish={()=>roll(undefined)}/> :
        pending ? <>
          {batch.length>1 && <p className="drop-progress">Кейс {batch.indexOf(pending)+1} из {batch.length} · Ожидают выбора работы — {batch.filter(r=>r.pending).length}</p>}
          {state.blocked && <p className="drop-error" role="status">{state.blocked}</p>}
          <Choice key={pending.id+"-"+pending.gained+"-"+pending.lost} result={pending} balances={balances} busy={busy || !!state.blocked}
            quickConfirm={quickConfirm} onToggleQuickConfirm={toggleQuickConfirm}
            choose={slot=>act(()=>drop.choose(pending.id,slot,Math.round((pending.gained+pending.lost)*100)/100))}/>
          {batch.length>1 && <Summary rows={batch}/>}
        </> :
        result ? <section className="drop-result" style={color(result.theme)} aria-live="polite">
          <small>{result.title}</small>
          {batch.length>1 ? <><h1>Итоги открытия</h1><Summary rows={batch}/></> :
            <><Emblem item={result}/><h1>{label(result)}</h1><p>{details(result)}</p></>}
          <button className="drop-action" onClick={()=>{show(undefined);select(undefined);}}>К каталогу</button>
        </section> :
        box ? <CaseView key={box.id+"-"+revision+"-"+JSON.stringify(balances)+"-"+state.blocked} box={box} balances={balances} blocked={state.blocked}
          busy={busy} close={()=>select(undefined)} open={(funding,count)=>act(()=>drop.open({
            id:box.id,revision:state.config.revision,funding,count,previous:latest?.id??null,
          }),box)}/> :
        <Catalog boxes={state.config.cases} select={b=>{select(b.id);fail("");}}/>}
      {history && state && <Modal open title="Мои открытия" onClose={()=>inspect(false)}>
        {!state.history.length && <p>Вы ещё не открывали кейсы.</p>}
        {state.history.map(r=><div key={r.id} className="drop-row">
          <Emblem item={r}/><div><small>{new Date(r.openedAt).toLocaleString("ru-RU")} · {receipt(r)}</small>
            <b>{r.title} · {label(r)}</b><span>{details(r)}</span></div>
        </div>)}
      </Modal>}
    </div>
  </main>;
}
