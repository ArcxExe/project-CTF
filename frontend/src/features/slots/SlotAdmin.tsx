import { useEffect, useState } from "react";
import { Save, RefreshCw, RotateCcw, ChevronDown, Coins, Sparkles, SlidersHorizontal, Wallet, Route } from "lucide-react";
import { LineSettings } from "./LineSettings";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Input } from "@/shared/ui/Input/Input";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { slots, message, type Admin, type Rules } from "./api";
import { SlotHistory } from "./SlotHistory";
import { CombinationSettings } from "./CombinationSettings";
import { SymbolDefs } from "./Symbols";
import "./slots.css";

import { distribution } from "./slotMath";
import { PrizePreview } from "./PrizePreview";

export function SlotAdmin() {
  const [data,setData] = useState<Admin>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [initial,setInitial] = useState<Admin["settings"]>();
  const [section,setSection] = useState("");
  const [resetOpen,setResetOpen] = useState(false);
  const [saved,setSaved] = useState("");
  const filters = useHistoryFilters(async query => {
    const page = await slots.admin(query);
    setData(prev => prev && {...page,settings:prev.settings});
  });
  useEffect(() => { slots.admin().then(page=>{setData(page);setInitial(page.settings);}).catch(e => setError(message(e))); }, []);
  if (!data) return <p>{error || "Загрузка настроек…"}</p>;
  const {settings,history,historyInfo} = data;
  const rules = settings.rules;
  const {table} = rules;
  const {expected,invalid} = distribution(rules);
  function edit(patch: Partial<Rules>) {
    setSaved("");
    setError("");
    setData(prev => prev && {...prev, settings:{...settings,rules:{...rules,...patch}}});
  }
  const sources = (["CTF","LAB","KT"] as const).filter(key=>rules.limits[key].enabled);
  const sections = [
    {id:"limits", icon:Wallet, title:"Ставки", detail:sources.map(key=>{
      const limit = rules.limits[key];
      return STAKE_SOURCE_LABELS[key]+" "+limit.min+"–"+limit.max;
    }).join(" · ") || "Все источники отключены"},
    {id:"payouts", icon:Coins, title:"Выплаты", detail:"Множители за линии и бонусы"},
    {id:"lines", icon:Route, title:"Линии выплат", detail:"Активных линий · "+table.lines.length+" из 243"},
    {id:"factors", icon:SlidersHorizontal, title:"Частота комбинаций", detail:"Тонкая настройка шансов отдельных комбинаций"},
    {id:"preview", icon:Sparkles, title:"Анимации выигрыша", detail:"Скорость "+(table.levels.speedPercent/100).toLocaleString("ru-RU")+"× · Пороги и предпросмотр"},
  ];
  async function clearHistory() {
    setBusy(true);
    try {
      const page = await slots.clearAdminHistory();
      setData(prev => prev && {...page,settings:prev.settings});
      filters.reset();
    } finally { setBusy(false); }
  }
  async function save(nextRules:Rules, reset=false) {
    if (busy || (!reset && invalid)) return;
    setBusy(true);
    setSaved("");
    setError("");
    try {
      const next = await slots.configure({...settings,rules:nextRules});
      setData(prev => prev && {...prev,settings:next});
      setInitial(next);
      setSaved(reset ? "Стандартные настройки восстановлены" : "Настройки сохранены");
      if (reset) setSection("");
    } catch(e) { setError(message(e)); }
    finally { setBusy(false); setResetOpen(false); }
  }
  return <div className="space-y-5">
    <SymbolDefs/>
    <PageHeader title="Додеп / Слоты" subtitle="Общие настройки для всех студентов"/>
    <Card>
      <form onSubmit={e=>{e.preventDefault();void save(rules);}}>
        <fieldset className="min-w-0 space-y-5" disabled={busy}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-3 font-semibold">
              <input type="checkbox" className="peer sr-only" checked={rules.enabled}
                onChange={e => edit({enabled:e.target.checked})}/>
              <span className="w-11 rounded-full bg-slate-400 p-1 transition-colors after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2"/>
              Включить слоты на баллы
            </label>
            <Button variant="ghost" type="button" size="sm" disabled={filters.loading} onClick={()=>setResetOpen(true)}>
              <RotateCcw size={15}/>Сбросить настройки
            </Button>
          </div>
          <div className="grid items-center gap-4 md:grid-cols-2 md:gap-8">
            <label className="text-sm font-semibold">Шанс выигрыша
              <output className="float-right text-base tabular-nums text-primary">{rules.winChance}%</output>
              <input type="range" aria-label="Шанс выигрыша" min={0} max={100} step={1} value={rules.winChance}
                className="my-2 block w-full cursor-pointer accent-primary" onChange={e=>edit({winChance:+e.target.value})}/>
              <span className="text-xs font-normal text-muted-foreground">В среднем {rules.winChance} из 100 вращений будут выигрышными</span>
            </label>
            <div className="rounded-md bg-muted px-4 py-3 text-sm">
              Средняя выплата со 100 баллов
              <strong className="ml-2 tabular-nums">{invalid ? "—" : expected.toLocaleString("ru-RU",{maximumFractionDigits:2})+" б."}</strong>
              <p className="mt-1 text-xs text-muted-foreground">Включает ставку. Расчёт до округления и переноса баллов.</p>
              {!invalid && expected>100 && <p className="mt-1 font-medium text-warning">В среднем игроки получают больше, чем ставят.</p>}
            </div>
          </div>
          <div className="divide-y divide-border border-y border-border">
            {sections.map(({id,icon:Icon,title,detail})=><div key={id}>
              <button type="button" aria-expanded={section===id} aria-controls={"slot-"+id}
                className="group flex w-full items-center gap-3 py-3 text-left text-sm hover:text-primary"
                onClick={()=>setSection(section===id ? "" : id)}>
                <span className="rounded-md bg-primary/10 p-2 text-primary"><Icon size={18}/></span>
                <span className="flex flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
                  <strong className="font-semibold sm:w-48">{title}</strong>
                  <span className="text-xs text-muted-foreground sm:text-sm">{detail}</span>
                </span>
                <ChevronDown className="transition-transform group-aria-expanded:rotate-180" size={17}/>
              </button>
              <div id={"slot-"+id} hidden={section!==id}>
                {section===id && <div className="space-y-4 pb-5 pt-2">
                  {id==="preview" && <PrizePreview table={table} invalid={!!invalid} change={levels=>edit({table:{...table,levels}})}/>}
                  {id==="lines" && <LineSettings lines={table.lines} change={lines=>edit({table:{...table,lines}})}/>}
                  {(id==="payouts" || id==="factors") && <CombinationSettings field={id} rules={rules} edit={edit}/>}
                  {id==="limits" && (["CTF","LAB","KT"] as const).map(source => {
                    const limit = rules.limits[source];
                    const change = (patch: Partial<typeof limit>) => edit({limits:{...rules.limits,[source]:{...limit,...patch}}});
                    const step = source === "CTF" ? 1 : 0.01;
                    return <div key={source} className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3">
                      <label className="col-span-2 flex gap-2 text-sm sm:col-span-1">
                        <input type="checkbox" checked={limit.enabled} className="accent-primary"
                          onChange={e => change({enabled:e.target.checked})}/>{STAKE_SOURCE_LABELS[source]}
                      </label>
                      {(["min","max"] as const).map(key =>
                        <Input key={key} type="number" label={key === "min" ? "Минимум" : "Максимум"}
                          step={step} required min={step} max={{CTF:100000,LAB:143,KT:100}[source]}
                          value={limit[key] || ""} onChange={e => change({[key]:+e.target.value})}/>)}
                    </div>;
                  })}
                </div>}
              </div>
            </div>)}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button disabled={filters.loading || !!invalid} type="submit"><Save size={16}/>Сохранить настройки</Button>
            {initial && rules!==initial.rules && <Button variant="ghost" type="button" onClick={()=>{
              setData({...data,settings:initial});setError("");setSaved("");
            }}>Отменить правки</Button>}
            {invalid && <p role="alert" className="text-danger">{invalid}</p>}
            {saved && <span role="status" className="text-success">{saved}</span>}
            {error && <span role="alert" className="text-danger">{error}</span>}
          </div>
        </fieldset>
      </form>
    </Card>
    <Modal open={resetOpen} title="Вернуть стандартные настройки?" onClose={()=>{if (!busy) setResetOpen(false);}}>
      <p className="text-sm">Слоты отключатся. Шанс выигрыша вернётся к {data.defaults.winChance}%. Ставки, выплаты,
        частоты комбинаций и пороги анимаций вернутся к исходным значениям.
        Ваши линии заменятся стандартным набором из {data.defaults.table.lines.length} линий выплат.</p>
      <p className="mt-2 text-sm">Сброс применится сразу. Баллы студентов и история игр сохранятся.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={()=>setResetOpen(false)}>Отмена</Button>
        <Button disabled={busy} onClick={()=>void save(data.defaults,true)}>Сбросить</Button>
      </div>
    </Modal>
    <div className="flex justify-end">
      <Button variant="secondary" size="sm" disabled={busy || filters.loading}
        onClick={() => filters.change({page:filters.filter.page})}><RefreshCw size={14}/>Обновить историю</Button>
    </div>
    <SlotHistory rows={history} info={historyInfo} controls={filters} busy={busy} onClear={clearHistory}/>
  </div>;
}
