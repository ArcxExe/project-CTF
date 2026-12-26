import { useCallback, useEffect, useState } from "react";
import { History, RotateCcw } from "lucide-react";
import { StudentSearch } from "@/features/lottery/ui/StudentSearch";
import {
  scoreAdjustmentsApi,
  type ScoreAdjustmentDirection,
  type ScoreAdjustmentHistoryQuery,
  type ScoreAdjustmentResponse,
  type ScoreAdjustmentSortOrder,
} from "@/shared/api/services/scoreAdjustments";
import type { Competition } from "@/shared/types/competition";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

interface ScoreAdjustmentHistorySectionProps {
  competitions: Competition[];
  refreshKey: number;
}

const NO_GROUP = "ungrouped";
const NO_COMPETITION = "__none__";

interface FilterState {
  group: string;
  student: string;
  competition: string;
  direction: "" | ScoreAdjustmentDirection;
  order: ScoreAdjustmentSortOrder;
  page: number;
}

const INITIAL_FILTER: FilterState = {
  group: "",
  student: "",
  competition: "",
  direction: "",
  order: "NEWEST",
  page: 0,
};

function toQuery(filter: FilterState): ScoreAdjustmentHistoryQuery {
  return {
    ungrouped: filter.group === NO_GROUP ? true : undefined,
    groupId: filter.group && filter.group !== NO_GROUP ? filter.group : undefined,
    studentId: filter.student || undefined,
    withoutCompetition: filter.competition === NO_COMPETITION ? true : undefined,
    competitionId:
      filter.competition && filter.competition !== NO_COMPETITION
        ? filter.competition
        : undefined,
    direction: filter.direction || undefined,
    order: filter.order,
    page: filter.page > 0 ? filter.page : undefined,
  };
}

function isFilterChanged(filter: FilterState): boolean {
  return (
    filter.group !== "" ||
    filter.student !== "" ||
    filter.competition !== "" ||
    filter.direction !== "" ||
    filter.order !== "NEWEST" ||
    filter.page > 0
  );
}

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function ScoreAdjustmentHistorySection({
  competitions,
  refreshKey,
}: ScoreAdjustmentHistorySectionProps) {
  const [filter, setFilter] = useState<FilterState>(INITIAL_FILTER);
  const [items, setItems] = useState<ScoreAdjustmentResponse[]>([]);
  const [info, setInfo] = useState<GameHistoryInfo>({
    total: 0,
    pageSize: 100,
    players: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchHistory = useCallback(async (nextFilter: FilterState) => {
    setLoading(true);
    setError("");
    try {
      const response = await scoreAdjustmentsApi.getAdminHistory(toQuery(nextFilter));
      setItems(response.items ?? []);
      setInfo(
        response.historyInfo ?? {
          total: (response.items ?? []).length,
          pageSize: 100,
          players: [],
        },
      );
      setFilter(nextFilter);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не удалось загрузить историю корректировок",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const changeFilter = (patch: Partial<FilterState>) => {
    if (loading) {
      return;
    }
    const next: FilterState = { ...filter, page: 0, ...patch };
    void fetchHistory(next);
  };

  const groups = new Map(
    info.players.map((p) => [p.groupId ?? NO_GROUP, p.groupName ?? "Без группы"]),
  );
  const players = info.players
    .filter((p) => !filter.group || (p.groupId ?? NO_GROUP) === filter.group)
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "ru") ||
        (a.groupName ?? "").localeCompare(b.groupName ?? "", "ru", { numeric: true }),
    );
  const start = filter.page * info.pageSize;
  const end = Math.min(start + info.pageSize, info.total);
  const changed = isFilterChanged(filter);

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <History className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>История корректировок баллов</span>
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Записи о ручных и автоматических корректировках баллов CTF.
          </p>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          Всего записей: {info.total}
        </span>
      </div>

      <fieldset
        disabled={loading}
        className="mb-3 min-w-0 space-y-2"
        aria-label="Фильтры истории корректировок"
      >
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1.6fr_1.2fr_0.9fr_1fr]">
          <select
            className="ui-input min-w-0"
            aria-label="Фильтр по группе"
            value={filter.group}
            onChange={(e) => changeFilter({ group: e.target.value, student: "" })}
          >
            <option value="">Все группы</option>
            {[...groups]
              .sort((a, b) => a[1].localeCompare(b[1], "ru", { numeric: true }))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>

          <div className="flex min-w-0 gap-1.5">
            <select
              className="ui-input min-w-0 flex-1 truncate"
              aria-label="Фильтр по студенту"
              value={filter.student}
              onChange={(e) => changeFilter({ student: e.target.value })}
            >
              <option value="">Все студенты</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.groupName ?? "Без группы"}
                </option>
              ))}
            </select>
            <StudentSearch
              players={players}
              selected={filter.student}
              group={groups.get(filter.group)}
              onSelect={(student) => changeFilter({ student })}
            />
          </div>

          <select
            className="ui-input min-w-0"
            aria-label="Фильтр по соревнованию"
            value={filter.competition}
            onChange={(e) => changeFilter({ competition: e.target.value })}
          >
            <option value="">Все соревнования</option>
            <option value={NO_COMPETITION}>Без соревнования</option>
            {competitions.map((comp) => (
              <option key={comp.id} value={comp.id}>
                {comp.title}
              </option>
            ))}
          </select>

          <select
            className="ui-input min-w-0"
            aria-label="Тип корректировки"
            value={filter.direction}
            onChange={(e) =>
              changeFilter({ direction: e.target.value as "" | ScoreAdjustmentDirection })
            }
          >
            <option value="">Все изменения</option>
            <option value="POSITIVE">Начисления (+)</option>
            <option value="NEGATIVE">Списания (−)</option>
          </select>

          <select
            className="ui-input min-w-0"
            aria-label="Сортировка истории"
            value={filter.order}
            onChange={(e) =>
              changeFilter({ order: e.target.value as ScoreAdjustmentSortOrder })
            }
          >
            <option value="NEWEST">Сначала новые</option>
            <option value="OLDEST">Сначала старые</option>
            <option value="POINTS_DESC">Баллы ↓</option>
            <option value="POINTS_ASC">Баллы ↑</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span role="status" className="mr-auto tabular-nums">
            {loading
              ? "Загрузка…"
              : start < end
                ? `Показано ${start + 1}–${end} из ${info.total}`
                : "Записей не найдено"}
          </span>
          {changed && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => changeFilter(INITIAL_FILTER)}
            >
              <RotateCcw size={14} aria-hidden="true" /> Сбросить фильтры
            </Button>
          )}
          {(filter.page > 0 || end < info.total) && (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!filter.page}
                onClick={() => changeFilter({ page: filter.page - 1 })}
              >
                Назад
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={end >= info.total}
                onClick={() => changeFilter({ page: filter.page + 1 })}
              >
                Далее
              </Button>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </fieldset>

      {items.length === 0 ? (
        <div className="py-6 text-center text-sm text-muted-foreground">
          {changed ? "По выбранным фильтрам корректировок нет." : "Корректировок пока нет."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table
            aria-label="История корректировок баллов"
            className="w-full min-w-[700px] border-collapse text-sm"
          >
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2.5 pr-3 font-semibold">Время</th>
                <th className="py-2.5 pr-3 font-semibold">Студент</th>
                <th className="py-2.5 pr-3 font-semibold">Соревнование</th>
                <th className="py-2.5 pr-3 font-semibold">За что</th>
                <th className="py-2.5 pr-3 font-semibold">Автор</th>
                <th className="py-2.5 font-semibold">Сколько</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((adj) => {
                const isNegative = adj.points < 0;
                const amount = adj.points > 0 ? `+${adj.points}` : String(adj.points);
                return (
                  <tr key={adj.id} className="hover:bg-surface-hover/50">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {dateFormatter.format(new Date(adj.createdAt))}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-foreground">{adj.studentName}</div>
                      <div className="text-xs text-muted-foreground">
                        {adj.groupName ?? "Без группы"}
                        {adj.username && adj.username !== "Неизвестно" ? ` · ${adj.username}` : ""}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-muted-foreground">
                      {adj.competitionTitle ?? "Без соревнования"}
                    </td>
                    <td className="py-2.5 pr-3">{adj.reason}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {adj.createdBy || "—"}
                    </td>
                    <td className="py-2.5 whitespace-nowrap">
                      <span
                        className={
                          isNegative
                            ? "font-bold text-danger tabular-nums"
                            : "font-bold text-success tabular-nums"
                        }
                      >
                        {amount}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
