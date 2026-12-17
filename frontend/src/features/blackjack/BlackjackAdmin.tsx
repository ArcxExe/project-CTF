import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { blackjackApi, type AdminState, type Limit, type Source } from "./api";
import { History } from "./History";
import { useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";

export function BlackjackAdmin() {
  const [data, setData] = useState<AdminState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const controls = useHistoryFilters(async query => {
    const page = await blackjackApi.admin(query);
    setData(prev => prev && { ...prev, history: page.history, historyInfo: page.historyInfo });
  });
  useEffect(() => {
    blackjackApi.admin().then(setData).catch(e => setError(e.message));
  }, []);
  if (!data) return error ? <p role="alert">{error}</p> : <Loader label="Загрузка настроек блэкджека…" />;
  const { settings, history } = data;

  function change(patch: Partial<typeof settings>) {
    setSaved(false);
    setError("");
    setData(prev => prev && { ...prev, settings: { ...prev.settings, ...patch } });
  }
  function updateLimit(key: Source, patch: Partial<Limit>) {
    change({ limits: { ...settings.limits, [key]: { ...settings.limits[key], ...patch } } });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await blackjackApi.configure(settings);
      setData(prev => controls.changed && prev ? { ...prev, settings: result.settings } : result);
      setSaved(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось сохранить настройки");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <PageHeader title="Додеп / Блэкджек" subtitle="Изменения действуют со следующей раздачи. Начатые партии можно доиграть после отключения." />
      <form onSubmit={save}>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <Card className="space-y-5">
            <label className="flex items-center gap-3 font-medium">
              <input className="h-4 w-4 accent-primary" type="checkbox" checked={settings.enabled}
                onChange={e => change({ enabled: e.target.checked })} />
              Разрешить студентам играть в блэкджек
            </label>
            <div className="space-y-3 border-t border-border pt-5">
              <label htmlFor="dealer-edge" className="flex items-center justify-between gap-3 font-semibold">
                Преимущество дилера
                <output className="text-lg tabular-nums text-primary">{settings.dealerEdge}%</output>
              </label>
              <input id="dealer-edge" type="range" className="block w-full accent-primary" min={0} max={100}
                value={settings.dealerEdge} onChange={e => change({ dealerEdge: Number(e.target.value) })} />
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>0% · Случайная раздача</span>
                <Button type="button" size="sm" variant="secondary" onClick={() => change({ dealerEdge: 0 })}>Сбросить</Button>
              </div>
              <p className="text-sm font-medium tabular-nums">
                Победа дилера предрешена — {settings.dealerEdge}% · Случайная раздача — {100 - settings.dealerEdge}%
              </p>
              <p className="text-sm text-muted-foreground">
                Сервер независимо выбирает тип каждой новой раздачи. В предрешённой раздаче дилер выигрывает
                при любом ходе. В случайной раздаче он тоже может выиграть. Порядок карт фиксируется до первого хода.
              </p>
            </div>
          </Card>
          <Card className="space-y-4">
            <h2 className="font-semibold">Источники баллов и лимиты</h2>
            <p className="text-sm text-muted-foreground">Минимум для первой ставки и максимум на всю раздачу с учётом удвоения и разделения. Шаг для CTF — 2, для ЛР и КТ — 0,02.</p>
            {(["CTF", "LAB", "KT"] as const).map(key => {
              const limit = settings.limits[key];
              const step = key === "CTF" ? 2 : 0.02;
              return (
                <div key={key} className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3">
                  <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-1">
                    <input type="checkbox" className="accent-primary" checked={limit.enabled}
                      onChange={e => updateLimit(key, { enabled: e.target.checked })} />
                    {STAKE_SOURCE_LABELS[key]}
                  </label>
                  {(["min", "max"] as const).map(field =>
                    <Input key={field} label={field === "min" ? "Минимум" : "Максимум"} type="number"
                      aria-label={key + (field === "min" ? " минимум" : " максимум")} required min={step} step={step}
                      max={{ CTF: 100000, LAB: 143, KT: 100 }[key]} value={limit[field] || ""}
                      onChange={e => updateLimit(key, { [field]: Number(e.target.value) })} />
                  )}
                </div>
              );
            })}
          </Card>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button type="submit" disabled={controls.loading}><Save size={16} /> Сохранить настройки</Button>
            {error && <span role="alert" className="text-danger">{error}</span>}
            {saved && <span role="status" className="text-success">Настройки сохранены</span>}
          </div>
        </fieldset>
      </form>
      <History entries={history} admin info={data.historyInfo} controls={controls} busy={busy} onClear={async () => {
        setBusy(true);
        try {
          const refreshed = await blackjackApi.clearAdminHistory();
          controls.reset();
          setData({ ...refreshed, settings });
        } finally {
          setBusy(false);
        }
      }} />
    </div>
  );
}
