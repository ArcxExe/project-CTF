import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw, Trophy } from "lucide-react";
import { lotteryApi } from "@/shared/api/services/lottery";
import { cn } from "@/shared/lib/cn";
import type {
  LotteryRatingGameFilter,
  LotteryRatingResponse,
  LotteryRatingRow,
} from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type SortKey =
  | "studentName"
  | "groupName"
  | "gamesCount"
  | "wonLab"
  | "wonCtf"
  | "wonKt"
  | "lostLab"
  | "lostCtf"
  | "lostKt"
  | "examGradesWon";

type SortDir = "asc" | "desc";

const GAME_FILTERS: Array<{ value: LotteryRatingGameFilter; label: string }> = [
  { value: "ALL", label: "Общий" },
  { value: "BLACKJACK", label: "Блэкджек" },
  { value: "WHEEL", label: "Колесо" },
  { value: "CRASH", label: "Ракета" },
  { value: "SLOTS", label: "Слоты" },
];

function formatNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

function formatExamBreakdown(counts: Record<string, number> | undefined): string | null {
  if (!counts) return null;
  const entries = Object.entries(counts)
    .map(([grade, count]) => [Number(grade), count] as const)
    .filter(([grade, count]) => Number.isFinite(grade) && count > 0)
    .sort((a, b) => b[0] - a[0]);
  if (entries.length === 0) return null;
  return entries.map(([grade, count]) => `${grade}×${count}`).join(", ");
}

export function LotteryRatingTab({ admin = false }: { admin?: boolean }) {
  const [gameFilter, setGameFilter] = useState<LotteryRatingGameFilter>("ALL");
  const [groupFilter, setGroupFilter] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("gamesCount");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [data, setData] = useState<LotteryRatingResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadRating = useCallback(
    async (game: LotteryRatingGameFilter) => {
      const reqId = ++requestIdRef.current;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await lotteryApi.getRating(game, admin);
        if (requestIdRef.current !== reqId) return;
        setData(res);
      } catch (error) {
        if (requestIdRef.current !== reqId) return;
        setErrorMsg(error instanceof Error ? error.message : "Не удалось загрузить рейтинг");
      } finally {
        if (requestIdRef.current === reqId) {
          setIsLoading(false);
        }
      }
    },
    [admin],
  );

  useEffect(() => {
    void loadRating(gameFilter);
  }, [gameFilter, loadRating]);

  const rows = data?.rows ?? [];

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      if (row.groupName) {
        set.add(row.groupName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
  }, [rows]);

  useEffect(() => {
    if (groupFilter !== "ALL" && !groups.includes(groupFilter)) {
      setGroupFilter("ALL");
    }
  }, [groups, groupFilter]);

  const filteredAndSortedRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (groupFilter !== "ALL" && row.groupName !== groupFilter) {
        return false;
      }
      if (query) {
        const matchesName = row.studentName.toLowerCase().includes(query);
        const matchesGroup = row.groupName.toLowerCase().includes(query);
        if (!matchesName && !matchesGroup) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "studentName" || sortKey === "groupName") {
        cmp = a[sortKey].localeCompare(b[sortKey], "ru", { sensitivity: "base" });
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      if (cmp !== 0) {
        return sortDir === "asc" ? cmp : -cmp;
      }
      if (b.gamesCount !== a.gamesCount) {
        return b.gamesCount - a.gamesCount;
      }
      return a.studentName.localeCompare(b.studentName, "ru", { sensitivity: "base" });
    });

    return sorted;
  }, [rows, groupFilter, search, sortKey, sortDir]);

  const totals = useMemo(() => {
    let games = 0;
    let grades = 0;
    for (const r of filteredAndSortedRows) {
      games += r.gamesCount;
      grades += r.examGradesWon;
    }
    return { players: filteredAndSortedRows.length, games, grades };
  }, [filteredAndSortedRows]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "studentName" || key === "groupName" ? "asc" : "desc");
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" aria-hidden="true" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
    );
  };

  const sortButton = (key: SortKey, label: string, alignRight = false) => (
    <button
      type="button"
      onClick={() => handleSort(key)}
      className={cn(
        "inline-flex items-center gap-1 font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm",
        alignRight && "ml-auto",
        sortKey === key && "text-foreground",
      )}
    >
      <span>{label}</span>
      {renderSortIcon(key)}
    </button>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={admin ? "Додеп / Рейтинг" : "Рейтинг Додепа"}
        subtitle="Сводная статистика по всем студентам: выигранные и проигранные баллы (ЛР, CTF, КТ) и полученные оценки."
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isLoading}
            onClick={() => void loadRating(gameFilter)}
          >
            <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} aria-hidden="true" />
            <span>Обновить</span>
          </Button>
        }
      />

      <Card className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">Игра</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Фильтр по играм">
              {GAME_FILTERS.map((f) => {
                const active = gameFilter === f.value;
                return (
                  <Button
                    key={f.value}
                    type="button"
                    size="sm"
                    variant={active ? "primary" : "secondary"}
                    aria-pressed={active}
                    onClick={() => setGameFilter(f.value)}
                  >
                    {f.label}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              <span>Группа</span>
              <select
                aria-label="Группа"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="h-10 min-w-[160px] rounded-sm border border-border bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="ALL">Все группы</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>

            <div className="w-full sm:w-64">
              <Input
                label="Поиск"
                aria-label="Поиск по ФИО"
                placeholder="Поиск по ФИО или группе..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <span>
              Участников: <strong className="text-foreground">{totals.players}</strong>
            </span>
          </span>
          <span>
            Всего игр: <strong className="text-foreground">{totals.games}</strong>
          </span>
          <span>
            Выиграно оценок: <strong className="text-foreground">{totals.grades}</strong>
          </span>
        </div>
      </Card>

      <Card>
        {isLoading && !data ? (
          <Loader label="Загрузка рейтинга..." />
        ) : errorMsg ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm text-danger" role="alert">
            <span>{errorMsg}</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => void loadRating(gameFilter)}>
              Повторить
            </Button>
          </div>
        ) : filteredAndSortedRows.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            {rows.length === 0
              ? "Пока нет ни одной сыгранной игры в выбранном режиме."
              : "По заданным фильтрам студенты не найдены."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th rowSpan={2} className="py-2 pr-3 font-semibold align-bottom">
                    #
                  </th>
                  <th rowSpan={2} className="py-2 pr-4 align-bottom">
                    {sortButton("studentName", "Студент (ФИО)")}
                  </th>
                  <th rowSpan={2} className="py-2 pr-4 align-bottom">
                    {sortButton("groupName", "Группа")}
                  </th>
                  <th rowSpan={2} className="py-2 pr-4 text-right align-bottom">
                    {sortButton("gamesCount", "Игр", true)}
                  </th>
                  <th
                    colSpan={3}
                    className="border-b border-l border-border px-2 py-1.5 text-center font-semibold text-success"
                  >
                    Выиграно
                  </th>
                  <th
                    colSpan={3}
                    className="border-b border-l border-border px-2 py-1.5 text-center font-semibold text-danger"
                  >
                    Проиграно
                  </th>
                  <th rowSpan={2} className="border-l border-border py-2 pl-4 text-right align-bottom">
                    {sortButton("examGradesWon", "Оценки", true)}
                  </th>
                </tr>
                <tr className="border-b border-border text-right text-xs uppercase text-muted-foreground">
                  <th className="border-l border-border px-2.5 py-2">{sortButton("wonLab", "ЛР", true)}</th>
                  <th className="px-2.5 py-2">{sortButton("wonCtf", "CTF", true)}</th>
                  <th className="px-2.5 py-2">{sortButton("wonKt", "КТ", true)}</th>
                  <th className="border-l border-border px-2.5 py-2">{sortButton("lostLab", "ЛР", true)}</th>
                  <th className="px-2.5 py-2">{sortButton("lostCtf", "CTF", true)}</th>
                  <th className="px-2.5 py-2">{sortButton("lostKt", "КТ", true)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {filteredAndSortedRows.map((row: LotteryRatingRow, idx: number) => {
                  const isCurrentUser = !admin && Boolean(data?.currentStudentId) && row.studentId === data?.currentStudentId;
                  const breakdown = formatExamBreakdown(row.examGradeCounts);
                  return (
                    <tr
                      key={row.studentId}
                      className={cn(
                        "hover:bg-surface-hover/50",
                        isCurrentUser && "bg-primary/10",
                      )}
                    >
                      <td className="py-2.5 pr-3 text-xs text-muted-foreground">{idx + 1}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2 font-medium text-foreground">
                          <span>{row.studentName}</span>
                          {isCurrentUser && <Badge tone="info">Вы</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-muted-foreground">
                        {row.groupName}
                      </td>
                      <td className="py-2.5 pr-4 text-right">
                        <div className="font-semibold text-foreground">{row.gamesCount}</div>
                        {gameFilter === "ALL" && (
                          <div className="whitespace-nowrap text-[11px] text-muted-foreground"
                            title="К — Колесо, Б — Блэкджек, Р — Ракета, С — Слоты">
                            К: {row.wheelSpinsCount} · Б: {row.blackjackRoundsCount} · Р: {row.crashRoundsCount}
                            {row.slotRoundsCount > 0 && " · С: " + row.slotRoundsCount}
                          </div>
                        )}
                      </td>
                      <td className={cn("border-l border-border px-2.5 py-2.5 text-right", row.wonLab > 0 ? "font-medium text-success" : "text-muted-foreground")}>
                        {formatNumber(row.wonLab)}
                      </td>
                      <td className={cn("px-2.5 py-2.5 text-right", row.wonCtf > 0 ? "font-medium text-success" : "text-muted-foreground")}>
                        {formatNumber(row.wonCtf)}
                      </td>
                      <td className={cn("px-2.5 py-2.5 text-right", row.wonKt > 0 ? "font-medium text-success" : "text-muted-foreground")}>
                        {formatNumber(row.wonKt)}
                      </td>
                      <td className={cn("border-l border-border px-2.5 py-2.5 text-right", row.lostLab > 0 ? "font-medium text-danger" : "text-muted-foreground")}>
                        {formatNumber(row.lostLab)}
                      </td>
                      <td className={cn("px-2.5 py-2.5 text-right", row.lostCtf > 0 ? "font-medium text-danger" : "text-muted-foreground")}>
                        {formatNumber(row.lostCtf)}
                      </td>
                      <td className={cn("px-2.5 py-2.5 text-right", row.lostKt > 0 ? "font-medium text-danger" : "text-muted-foreground")}>
                        {formatNumber(row.lostKt)}
                      </td>
                      <td className="border-l border-border py-2.5 pl-4 text-right whitespace-nowrap">
                        {row.examGradesWon > 0 ? (
                          <div>
                            <span className="font-semibold text-foreground">{row.examGradesWon}</span>
                            {breakdown && (
                              <span className="ml-1.5 text-xs text-muted-foreground">({breakdown})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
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
