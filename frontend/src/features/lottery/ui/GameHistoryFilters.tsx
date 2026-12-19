import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { StudentSearch } from "./StudentSearch";
import { Button } from "@/shared/ui/Button/Button";
import { STAKE_SOURCE_LABELS, type GameHistoryInfo } from "@/shared/types/lottery";

const initial = { group: "", student: "", source: "", order: "newest", outcome: "", page: 0 };
const noGroup = "ungrouped";

function queryString(filter: typeof initial) {
  const params = new URLSearchParams();
  if (filter.group === noGroup) params.set("ungrouped", "true");
  else if (filter.group) params.set("groupId", filter.group);
  if (filter.student) params.set("studentId", filter.student);
  if (filter.source) params.set("source", filter.source);
  if (filter.order === "oldest") params.set("oldest", "true");
  else if (filter.order !== "newest") params.set("order", filter.order);
  if (filter.outcome) params.set("outcome", filter.outcome);
  if (filter.page) params.set("page", String(filter.page));
  return params.size ? "?" + params : "";
}

export function useHistoryFilters(load: (query: string) => Promise<void>) {
  const [filter, setFilter] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function change(patch: Partial<typeof initial>) {
    if (loading) return;
    const next = { ...filter, page: 0, ...patch };
    setLoading(true);
    setError("");
    try {
      await load(queryString(next));
      setFilter(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить историю");
    } finally {
      setLoading(false);
    }
  }
  return { filter, loading, error, change, changed: !!queryString(filter),
    reset: () => { setFilter(initial); setError(""); } };
}

export type HistoryFilters = ReturnType<typeof useHistoryFilters>;

export function GameHistoryFilters({ info, controls, busy, orders, outcomes }: {
  orders?: Record<string, string>;
  outcomes?: Record<string, string>;
  info: GameHistoryInfo;
  controls: HistoryFilters;
  busy: boolean;
}) {
  const { filter, change, loading, error, changed } = controls;
  const groups = new Map(info.players.map(p => [p.groupId ?? noGroup, p.groupName ?? "Без группы"]));
  const players = info.players.filter(p => !filter.group || (p.groupId ?? noGroup) === filter.group)
    .sort((a, b) => a.name.localeCompare(b.name, "ru")
      || (a.groupName ?? "").localeCompare(b.groupName ?? "", "ru", { numeric: true }));
  const start = filter.page * info.pageSize;
  const end = Math.min(start + info.pageSize, info.total);
  return (
    <fieldset disabled={busy || loading} className="mb-3 min-w-0 space-y-2" aria-label="Фильтры истории">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1.7fr_1fr_1fr]">
        <select className="ui-input min-w-0" aria-label="Фильтр по группе" value={filter.group}
          onChange={e => change({ group: e.target.value, student: "" })}>
          <option value="">Все группы</option>
          {[...groups].sort((a, b) => a[1].localeCompare(b[1], "ru", { numeric: true })).map(([id, name]) =>
            <option key={id} value={id}>{name}</option>)}
        </select>
        <div className="flex min-w-0 gap-1.5">
          <select className="ui-input min-w-0 flex-1 truncate" aria-label="Фильтр по студенту" value={filter.student}
            onChange={e => change({ student: e.target.value })}>
            <option value="">Все студенты</option>
            {players.map(p => <option key={p.id} value={p.id}>{p.name} · {p.groupName ?? "Без группы"}</option>)}
          </select>
          <StudentSearch players={players} selected={filter.student} group={groups.get(filter.group)}
            onSelect={student => change({ student })} />
        </div>
        <select className="ui-input min-w-0" aria-label="Источник ставки" value={filter.source}
          onChange={e => change({ source: e.target.value })}>
          <option value="">Все источники</option>
          {Object.entries(STAKE_SOURCE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select className="ui-input min-w-0" aria-label="Сортировка истории" value={filter.order}
          onChange={e => change({ order: e.target.value })}>
          <option value="newest">Сначала новые</option>
          <option value="oldest">Сначала старые</option>
          {Object.entries(orders ?? {}).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {outcomes && <select className="ui-input min-w-0" aria-label="Исход игры" value={filter.outcome}
          onChange={e => change({ outcome: e.target.value })}>
          <option value="">Все исходы</option>
          {Object.entries(outcomes).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
        </select>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span role="status" className="mr-auto tabular-nums">
          {loading ? "Загрузка…" : start < end ? `Показано ${start + 1}–${end} из ${info.total}` : "Записей не найдено"}
        </span>
        {changed && <Button type="button" size="sm" variant="ghost" onClick={() => change(initial)}>
          <RotateCcw size={14} aria-hidden /> Сбросить фильтры
        </Button>}
        {(filter.page > 0 || end < info.total) && <>
          <Button type="button" size="sm" variant="secondary" disabled={!filter.page}
            onClick={() => change({ page: filter.page - 1 })}>Назад</Button>
          <Button type="button" size="sm" variant="secondary" disabled={end >= info.total}
            onClick={() => change({ page: filter.page + 1 })}>Далее</Button>
        </>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </fieldset>
  );
}
