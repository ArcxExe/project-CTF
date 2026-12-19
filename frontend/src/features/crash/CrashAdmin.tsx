import { useEffect, useState, type FormEvent } from "react";
import { Save, RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { crash, chance, message, multiple, beyondCap, type Admin, type Rules } from "./api";
import { CrashHistory } from "./CrashHistory";

const sliders = [
  ["launchRisk","Авария при старте",0,100,"%"],
  ["survival","Шанс каждого удвоения после старта",1,100,"%"],
  ["seconds","Время удвоения",2,15," с"],
] as const;

export function CrashAdmin() {
  const [data,setData] = useState<Admin>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [saved,setSaved] = useState(false);
  const filters = useHistoryFilters(async query => {
    const page = await crash.admin(query);
    setData(prev => prev && {...page,settings:prev.settings});
  });
  useEffect(() => { crash.admin().then(setData).catch(e => setError(message(e))); }, []);
  if (!data) return <p>{error || "Загрузка настроек…"}</p>;
  const {settings,history,historyInfo} = data;
  const rules = settings.rules;
  const best = rules.survival > 50 ? rules.cap : rules.minCashout;
  const profitable = best * chance(rules,best) > 100.00001;
  function edit(patch: Partial<Rules>) {
    setSaved(false);
    setError("");
    setData(prev => prev && {...prev, settings:{...settings,rules:{...rules,...patch}}});
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const next = await crash.configure(settings);
      setData(prev => prev && {...prev,settings:next});
      setSaved(true);
    } catch(e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <PageHeader title="Додеп / Ракета" subtitle="Новые условия действуют со следующего запуска. Начатые полёты завершатся по прежним правилам."/>
    <form onSubmit={save}>
      <fieldset className="min-w-0 space-y-4" disabled={busy}>
        <Card className="space-y-5">
          <label className="flex items-center gap-3 font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={rules.enabled}
              onChange={e => edit({enabled:e.target.checked})}/> Разрешить полёты на баллы
          </label>
          <div className="grid gap-5 border-t border-border pt-4 md:grid-cols-3 md:gap-x-8">
            {sliders.map(([key,label,min,max,unit]) => <div key={key}>
              <label htmlFor={"flight-"+key} className="mb-2 flex items-center justify-between gap-2 text-sm font-medium">
                {label}<output className="text-lg font-semibold tabular-nums text-primary">{rules[key]}{unit}</output>
              </label>
              <input id={"flight-"+key} type="range" min={min} max={max} value={rules[key]} className="w-full accent-primary"
                onChange={e => edit({[key]:+e.target.value})}/>
            </div>)}
          </div>
          <div className="space-y-3 rounded-md bg-muted p-4">
            <h3 className="text-sm font-semibold">Вероятность достичь множителя с учётом старта</h3>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums">
            {[...new Set([rules.minCashout,1.5,2,4,8,rules.cap])].filter(x => x >= rules.minCashout && x <= rules.cap).map(x =>
                <span key={x}>{x.toLocaleString("ru-RU")}× · <b>{chance(rules,x).toLocaleString("ru-RU",{maximumFractionDigits:2})}%</b></span>)}
            </div>
            <p className="text-xs text-muted-foreground">Авария возможна между удвоениями. Скорость меняет время на решение.</p>
            {profitable && <p className="text-sm font-semibold text-warning" role="status">
              При выводе на {multiple(best)} средняя выплата до округления превышает ставку.
              Чтобы исключить систематический прирост, снизьте шанс удвоения или увеличьте риск на старте.
            </p>}
          </div>
        </Card>
        <Card className="space-y-4">
          <h2 className="font-semibold">Вывод и частота полётов</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <Input label="Вывод от, ×" type="number" min={1.01} max={rules.cap || 1000} step={0.01}
              required value={rules.minCashout || ""} onChange={e => edit({minCashout:+e.target.value})}/>
            <Input label="Предел полёта, ×" type="number" min={1.01} max={1000} step={0.01}
              required value={rules.cap || ""} onChange={e => edit({cap:+e.target.value})}/>
            <Input label="Запуски за 24 часа" type="number" min={0} max={1000} step={1} required
              value={rules.dailyLimit} onChange={e => edit({dailyLimit:+e.target.value})}/>
          </div>
          {rules.cap >= 1.01 && rules.cap <= 1000 && <p className="rounded-sm bg-muted p-3 text-sm">
            Последняя отметка для вывода — <strong>{multiple(rules.cap)}</strong>. Если студент не забрал выигрыш
            и не настроил автовывод, на <strong>{multiple(beyondCap(rules.cap))}</strong> ставка сгорит.
            Ракета может разбиться и раньше.
          </p>}
          <p className="text-sm text-muted-foreground">
            Порог действует для ручного и автоматического вывода. Предел от 1,01× до 1 000×.
            Лимит учитывает все источники баллов каждого студента за последние 24 часа. Укажите 0 для игры без лимита.
          </p>
          {rules.minCashout > rules.cap && <p className="text-sm text-danger">Порог вывода выше предела полёта.</p>}
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Источники баллов и ставки</h2>
          {(["CTF","LAB","KT"] as const).map(source => {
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
        </Card>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Button disabled={filters.loading} type="submit"><Save size={16}/>Сохранить настройки</Button>
          {saved && <span role="status" className="text-success">Настройки сохранены</span>}
          {error && <span role="alert" className="text-danger">{error}</span>}
        </div>
      </fieldset>
    </form>
    <div className="flex justify-end">
      <Button variant="secondary" size="sm" disabled={busy || filters.loading}
        onClick={() => filters.change({page:filters.filter.page})}><RefreshCw size={14}/>Обновить историю</Button>
    </div>
    <CrashHistory rows={history} info={historyInfo} controls={filters} busy={busy}/>
  </div>;
}
