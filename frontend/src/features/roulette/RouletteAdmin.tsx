import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Dices, Save, Trash2 } from "lucide-react";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { score, sourceLabel } from "@/features/blackjack/History";
import { GameHistoryFilters, useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { rouletteApi, type AdminState, type Limit, type Source } from "./api";
import { formatBetType } from "./stakes";
import { pocketColor } from "./wheelOrder";

const dateTime = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

const pocketDotClass = {
  red: "bg-[#c41e2a]",
  black: "bg-[#141414] ring-1 ring-border",
  green: "bg-[#0a9e52]",
} as const;

export default function RouletteAdmin() {
  const [data, setData] = useState<AdminState>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearError, setClearError] = useState("");
  const controls = useHistoryFilters(async query => {
    const page = await rouletteApi.admin(query);
    setData(prev => prev && { ...prev, history: page.history, historyInfo: page.historyInfo });
  });
  useEffect(() => {
    rouletteApi.admin().then(setData).catch(e => setError(e.message));
  }, []);
  if (!data) return error ? <p role="alert">{error}</p> : <Loader label="Загрузка рулетки…" />;
  const { settings, history, historyInfo } = data;
  const players = new Map(historyInfo?.players.map(p => [p.id, p]));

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
  async function clearHistory() {
    if (busy) return;
    setBusy(true);
    setClearError("");
    try {
      const refreshed = await rouletteApi.clearAdminHistory();
      controls.reset();
      setData({ ...refreshed, settings });
      setConfirmingClear(false);
    } catch (err) {
      setClearError(err instanceof Error ? err.message : "Не удалось очистить историю");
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
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">История спинов студентов</h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Dices className="h-4 w-4" aria-hidden="true" />
              <span>Всего записей: {historyInfo?.total ?? history.length}</span>
            </span>
            <Button type="button" variant="secondary" size="sm"
              disabled={busy || controls.loading || !history.length}
              onClick={() => { setClearError(""); setConfirmingClear(true); }}>
              <Trash2 size={15} aria-hidden /> Очистить журнал
            </Button>
          </div>
        </div>
        {historyInfo && <GameHistoryFilters info={historyInfo} controls={controls} busy={busy} />}
        <Modal open={confirmingClear} title="Очистить историю спинов?"
          onClose={() => { if (!busy) setConfirmingClear(false); }}>
          <p className="mb-2 text-sm font-medium">Очистка затронет все группы и страницы независимо от фильтров.</p>
          <p className="text-sm text-muted-foreground">
            Все спины исчезнут только из вашей истории. Баллы и история других пользователей сохранятся.
          </p>
          {clearError && <p role="alert" className="mt-3 text-sm text-danger">{clearError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirmingClear(false)}>Отмена</Button>
            <Button type="button" variant="danger" disabled={busy} onClick={() => void clearHistory()}>Очистить</Button>
          </div>
        </Modal>
        {!history.length ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            {controls.changed ? "По выбранным фильтрам спинов нет." : "Спинов пока нет"}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label="История спинов студентов" className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  {["Время", "Студент", "Ставка", "Выпало", "Баллы", "Исход", "Статус"].map(label => (
                    <th key={label} scope="col" className="py-2.5 pr-3 font-semibold last:pr-0">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map(e => {
                  const s = e.spin;
                  const won = s.totalDelta > 0 || s.remaining > 0;
                  const lost = s.totalDelta < 0;
                  const color = pocketColor(s.pocket);
                  return (
                    <tr key={s.id} className="hover:bg-surface-hover/50">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-muted-foreground">
                        <time dateTime={s.createdAt}>{dateTime.format(new Date(s.createdAt))}</time>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-foreground">{e.student ?? "—"}</div>
                        {e.studentId && (
                          <div className="text-xs text-muted-foreground">
                            {players.get(e.studentId)?.groupName ?? "Без группы"}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="whitespace-nowrap">
                          {STAKE_SOURCE_LABELS[s.source]}{s.slot != null ? ` ${s.slot}` : ""}:{" "}
                          <span className="font-semibold">{s.totalStake.toLocaleString("ru-RU")}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {s.bets.map(b => formatBetType(b.type, b.pocket)).join(", ")}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${pocketDotClass[color]}`} />
                          {s.pocket}
                        </span>
                        <div className={`text-xs font-medium ${e.rigged ? "text-warning" : "text-primary"}`}>
                          {e.rigged ? "Подкрутка" : "Случайный"} · {e.houseEdge}%
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">
                        <span className={!s.totalDelta ? "text-muted-foreground" : s.totalDelta > 0 ? "font-medium text-success" : "font-medium text-danger"}>
                          {score(s.totalDelta)}
                        </span>
                        {s.transfers.map((t, i) => (
                          <div key={i} className="text-xs text-muted-foreground">
                            {sourceLabel(t)} · {score(t.delta)}
                          </div>
                        ))}
                        {s.remaining > 0 && (
                          <div className="text-xs text-warning">
                            Остаток · {s.remaining.toLocaleString("ru-RU")}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={won ? "success" : lost ? "danger" : "neutral"}>
                          {won ? "Победа" : lost ? "Проигрыш" : "В ноль"}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        {s.remaining > 0
                          ? <Badge tone="warning">К распределению</Badge>
                          : <Badge tone="success">Применено</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
