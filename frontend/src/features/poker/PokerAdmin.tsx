import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { Input } from "@/shared/ui/Input/Input";
import { AdminJournal } from "./History";
import { StudentAccess } from "./StudentAccess";
import { message, poker, type Admin, type Settings } from "./api";

const fields = [
  ["ctf", "За 1 балл CTF", 1, 10000], ["lab", "За 1 балл ЛР", 1, 10000], ["kt", "За 1 балл КТ", 1, 10000],
  ["blind", "Большой блайнд", 2, 1000], ["seconds", "Время хода, с", 10, 120],
] as const;

export default function PokerAdmin() {
  const [data, setData] = useState<Admin>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  async function load(config?: Admin["config"]) {
    setBusy(true); setError(""); setSaved(false);
    try {
      setData(await (config ? poker.configure(config) : poker.admin()));
      setDirty(false);
      setSaved(!!config);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  if (!data) return <p>{error || "Загрузка…"}</p>;
  const s = data.config.settings;
  function update(patch: Partial<Settings>) {
    setSaved(false);
    setDirty(true);
    setData(d => d && ({ ...d, config: { ...d.config, settings: { ...d.config.settings, ...patch } } }));
  }
  return <div className="space-y-5">
    <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground" to="/admin/lottery"><ArrowLeft size={15} /> Додеп</Link>
    <PageHeader title="Техасский холдем" subtitle="Доступ, курс фишек и правила новых столов" actions={
      <Button variant="secondary" disabled={busy} onClick={() => load()}><RefreshCw size={16} /> Обновить</Button>} />
    <Card><form className="space-y-5" onSubmit={e => { e.preventDefault(); void load(data.config); }}>
      <fieldset className="min-w-0 space-y-4" disabled={busy}>
        <div className="flex flex-wrap gap-5">
          <label className="flex gap-2 font-medium"><input type="checkbox" checked={s.enabled} onChange={e => update({ enabled: e.target.checked })} /> Открыть покер студентам</label>
          <label className="flex gap-2"><input type="checkbox" checked={s.practiceOnly} onChange={e => update({ practiceOnly: e.target.checked })} /> Только тренировки</label>
        </div>
        <p className="text-sm text-muted-foreground">При закрытии доступа текущие раздачи доигрываются. Возврат фишек остаётся доступным.</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <h2 className="font-semibold">Доступ по умолчанию</h2>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={s.onlySelected}
            onChange={e => update({ onlySelected: e.target.checked })}/> Только по личному разрешению</label>
        </div>
        {!s.onlySelected && <div className="flex max-h-40 flex-wrap gap-2 overflow-auto">
          <Button type="button" size="sm" aria-pressed={!s.groups.length}
            variant={!s.groups.length ? "primary" : "secondary"} onClick={() => update({ groups: [] })}>Все группы</Button>
          {data.groups.map(g => <Button key={g.id} type="button" size="sm" aria-pressed={s.groups.includes(g.id)}
            variant={s.groups.includes(g.id) ? "primary" : "secondary"} onClick={() => update({ groups:
              s.groups.includes(g.id) ? s.groups.filter(id => id !== g.id) : [...s.groups, g.id] })}>{g.name}</Button>)}
        </div>}
        <StudentAccess data={data} update={update} />
        <h2 className="font-semibold">Курс обмена и столы</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(([key,label,min,max]) =>
          <Input key={key} required type="number" min={min} max={max} step={key === "blind" ? 2 : 1} label={label}
            value={s[key] || ""} onChange={e => update({ [key]: +e.target.value })} />)}</div>
        <p className="text-sm text-muted-foreground">Курс указан в фишках. Возврат взносов идёт по исходному курсу. Малый блайнд равен половине большого. Изменения блайндов и времени действуют для новых столов.</p>
      </fieldset>
      <div className={`flex flex-wrap items-center gap-3 ${dirty ? "sticky bottom-2 z-10 rounded-sm border border-border bg-surface p-2 shadow-soft" : ""}`}>
        <Button disabled={busy}>Сохранить</Button>
        {dirty && !error && <span className="text-sm text-muted-foreground">Есть несохранённые изменения</span>}
        {saved && <span role="status">Сохранено</span>}{error && <span role="alert" className="text-danger">{error}</span>}</div>
    </form></Card>
    <Card className="space-y-3"><h2 className="font-semibold">Открытые столы · {data.rooms.length}</h2>
      {data.rooms.map(r => <p className="text-sm" key={r.id}>{r.title} {r.locked && "· Приватный"} · {r.practice ? "Тренировка" : "На фишки"} · {r.count}/{r.capacity} · {r.live ? "Игра" : "Ожидание"}</p>)}
    </Card>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <AdminJournal journal="HANDS" data={data} />
      <AdminJournal journal="EXCHANGES" data={data} />
    </div>
  </div>;
}
