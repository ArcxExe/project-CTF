import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { score, sourceLabel } from "@/features/blackjack/History";
import { useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { rouletteApi, type AdminState, type Limit, type Source } from "./api";

export default function RouletteAdmin() {
  const [data, setData] = useState<AdminState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const controls = useHistoryFilters(async query => {
    const page = await rouletteApi.admin(query);
    setData(prev => prev && { ...prev, history: page.history, historyInfo: page.historyInfo });
  });
  useEffect(() => {
    rouletteApi.admin().then(setData).catch(e => setError(e.message));
  }, []);
  if (!data) return error ? <p role="alert">{error}</p> : <Loader label="Загрузка рулетки…" />;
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
      const result = await rouletteApi.configure(settings);
      setData(prev => controls.changed && prev ? { ...prev, settings: result.settings } : result);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link to="/admin/lottery" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} /> Додеп / Лотерея
      </Link>
      <PageHeader title="Додеп / Рулетка" subtitle="Преимущество казино действует на каждый новый спин." />
      <form onSubmit={save}>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <Card className="space-y-5">
            <label className="flex items-center gap-3 font-medium">
              <input className="h-4 w-4 accent-primary" type="checkbox" checked={settings.enabled}
                onChange={e => change({ enabled: e.target.checked })} />
              Разрешить студентам играть в рулетку
            </label>
            <div className="space-y-3 border-t border-border pt-5">
              <label htmlFor="house-edge" className="flex items-center justify-between gap-3 font-semibold">
                Преимущество казино
                <output className="text-lg tabular-nums text-primary">{settings.houseEdge}%</output>
              </label>
              <input id="house-edge" type="range" className="block w-full accent-primary" min={0} max={100}
                value={settings.houseEdge} onChange={e => change({ houseEdge: Number(e.target.value) })} />
              <p className="text-sm font-medium tabular-nums">
                Подкрутка (проигрыш студенту) — {settings.houseEdge}% · Честный спин — {100 - settings.houseEdge}%
              </p>
            </div>
          </Card>
          <Card className="space-y-4">
            <h2 className="font-semibold">Источники баллов и лимиты</h2>
            {(["CTF", "LAB", "KT"] as const).map(key => {
              const limit = settings.limits[key];
              const step = key === "CTF" ? 2 : 1;
              return (
                <div key={key} className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3">
                  <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-1">
                    <input type="checkbox" className="accent-primary" checked={limit.enabled}
                      onChange={e => updateLimit(key, { enabled: e.target.checked })} />
                    {STAKE_SOURCE_LABELS[key]}
                  </label>
                  {(["min", "max"] as const).map(field =>
                    <Input key={field} label={field === "min" ? "Минимум" : "Максимум"} type="number"
                      required min={step} step={step} value={limit[field] || ""}
                      onChange={e => updateLimit(key, { [field]: Number(e.target.value) })} />
                  )}
                </div>
              );
            })}
          </Card>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button type="submit" disabled={controls.loading}><Save size={16} /> Сохранить</Button>
            {error && <span role="alert" className="text-danger">{error}</span>}
            {saved && <span role="status" className="text-success">Сохранено</span>}
          </div>
        </fieldset>
      </form>
      <Card className="overflow-x-auto">
        <h2 className="font-semibold mb-3">История спинов</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b border-border">
              <th className="p-2">Студент</th>
              <th>Карман</th>
              <th>Δ</th>
              <th>House</th>
              <th>Rigged</th>
            </tr>
          </thead>
          <tbody>
            {history.map(e => (
              <tr key={e.spin.id} className="border-b border-border/50">
                <td className="p-2">{e.student}</td>
                <td>{e.spin.pocket}</td>
                <td>
                  <div>{score(e.spin.totalDelta)}</div>
                  {e.spin.transfers.map((t, i) => (
                    <div key={i} className="text-xs text-muted-foreground">
                      {sourceLabel(t)} · {score(t.delta)}
                    </div>
                  ))}
                  {e.spin.remaining > 0 && (
                    <div className="text-xs text-warning">
                      Остаток · {e.spin.remaining.toLocaleString("ru-RU")}
                    </div>
                  )}
                </td>
                <td>{e.houseEdge}%</td>
                <td>{e.rigged ? "да" : "нет"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button type="button" className="mt-3" variant="secondary" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const refreshed = await rouletteApi.clearAdminHistory();
            controls.reset();
            setData({ ...refreshed, settings });
          } finally { setBusy(false); }
        }}>Очистить журнал</Button>
      </Card>
    </div>
  );
}