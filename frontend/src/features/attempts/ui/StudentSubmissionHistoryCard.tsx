import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";
import {
  ALL_COMPETITIONS_FILTER,
  ATTEMPT_HISTORY_SORT_OPTIONS,
  DEFAULT_ATTEMPT_HISTORY_CONTROLS,
  buildAttemptCompetitionOptions,
  computeAttemptHistorySummary,
  filterAndSortAttemptHistory,
  getAttemptCompetitionLabel,
  hasActiveAttemptHistoryControls,
  type AttemptHistoryControls,
  type AttemptHistorySortKey,
  type AttemptHistoryStatusFilter,
} from "@/shared/lib/attemptHistory";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

interface StudentSubmissionHistoryCardProps {
  history: AttemptHistoryEntry[];
  error?: string;
  onRetry: () => void;
}

export const StudentSubmissionHistoryCard = ({
  history,
  error,
  onRetry,
}: StudentSubmissionHistoryCardProps) => {
  const [controls, setControls] = useState<AttemptHistoryControls>(
    DEFAULT_ATTEMPT_HISTORY_CONTROLS,
  );

  const competitionOptions = useMemo(
    () => buildAttemptCompetitionOptions(history),
    [history],
  );

  useEffect(() => {
    if (
      controls.competition !== ALL_COMPETITIONS_FILTER &&
      !competitionOptions.some((option) => option.value === controls.competition)
    ) {
      setControls((current) => ({
        ...current,
        competition: ALL_COMPETITIONS_FILTER,
      }));
    }
  }, [competitionOptions, controls.competition]);

  const effectiveCompetition =
    controls.competition === ALL_COMPETITIONS_FILTER ||
    competitionOptions.some((option) => option.value === controls.competition)
      ? controls.competition
      : ALL_COMPETITIONS_FILTER;

  const effectiveControls = useMemo<AttemptHistoryControls>(
    () => ({
      ...controls,
      competition: effectiveCompetition,
    }),
    [controls, effectiveCompetition],
  );

  const summary = useMemo(
    () => computeAttemptHistorySummary(history, effectiveCompetition),
    [history, effectiveCompetition],
  );

  const visibleHistory = useMemo(
    () => filterAndSortAttemptHistory(history, effectiveControls),
    [history, effectiveControls],
  );

  const hasActiveControls = hasActiveAttemptHistoryControls(effectiveControls);
  const pointsLabel = `${summary.points > 0 ? "+" : ""}${summary.points} б.`;

  const toggleQuickStatus = (status: Exclude<AttemptHistoryStatusFilter, "all">) => {
    setControls((current) => ({
      ...current,
      status: current.status === status ? "all" : status,
    }));
  };

  return (
    <Card className="flex flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-foreground">История сабмитов CTF</h3>
          {history.length > 0 && (
            <Badge tone="neutral" className="tabular-nums">
              {visibleHistory.length === history.length
                ? history.length
                : `${visibleHistory.length} / ${history.length}`}
            </Badge>
          )}
        </div>

        {error ? (
          <div className="space-y-3 rounded-sm border border-danger/30 bg-danger/10 p-3.5">
            <p className="text-sm text-danger">{error}</p>
            <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
              Повторить
            </Button>
          </div>
        ) : history.length > 0 ? (
          <>
            <div
              className="flex flex-wrap items-center gap-1.5"
              aria-label="Сводка сабмитов"
            >
              <Badge tone="neutral" className="tabular-nums">
                <span>Всего:</span>
                <strong className="text-foreground">{summary.total}</strong>
              </Badge>

              <button
                type="button"
                aria-pressed={controls.status === "correct"}
                onClick={() => toggleQuickStatus("correct")}
                className={cn(
                  "inline-flex min-h-[26px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "border-emerald-500/25 bg-emerald-500/[0.12] text-success",
                  controls.status === "correct" && "ring-2 ring-primary ring-offset-1 ring-offset-card",
                )}
              >
                <span>Верно:</span>
                <strong>{summary.correct}</strong>
              </button>

              <button
                type="button"
                aria-pressed={controls.status === "incorrect"}
                onClick={() => toggleQuickStatus("incorrect")}
                className={cn(
                  "inline-flex min-h-[26px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "border-red-500/25 bg-red-500/[0.12] text-danger",
                  controls.status === "incorrect" && "ring-2 ring-primary ring-offset-1 ring-offset-card",
                )}
              >
                <span>Неверно:</span>
                <strong>{summary.incorrect}</strong>
              </button>

              <Badge tone="info" className="tabular-nums">
                <span>Сумма:</span>
                <strong>{pointsLabel}</strong>
                {summary.ratedOnly && (
                  <span
                    className="opacity-80"
                    title="Тестовые попытки не входят в зачётный итог"
                  >
                    зач.
                  </span>
                )}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
              <select
                className="ui-input min-h-[36px] w-full min-w-[140px] text-xs sm:w-auto sm:flex-1"
                aria-label="Фильтр по CTF"
                value={effectiveCompetition}
                onChange={(event) =>
                  setControls((current) => ({
                    ...current,
                    competition: event.target.value,
                  }))
                }
              >
                <option value={ALL_COMPETITIONS_FILTER}>Все CTF</option>
                {competitionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <select
                className="ui-input min-h-[36px] w-full min-w-[116px] text-xs sm:w-auto"
                aria-label="Фильтр по результату"
                value={controls.status}
                onChange={(event) =>
                  setControls((current) => ({
                    ...current,
                    status: event.target.value as AttemptHistoryStatusFilter,
                  }))
                }
              >
                <option value="all">Все статусы</option>
                <option value="correct">Верно</option>
                <option value="incorrect">Неверно</option>
              </select>

              <select
                className="ui-input min-h-[36px] w-full min-w-[148px] text-xs sm:w-auto"
                aria-label="Сортировка сабмитов"
                value={controls.sort}
                onChange={(event) =>
                  setControls((current) => ({
                    ...current,
                    sort: event.target.value as AttemptHistorySortKey,
                  }))
                }
              >
                {ATTEMPT_HISTORY_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              {hasActiveControls && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setControls(DEFAULT_ATTEMPT_HISTORY_CONTROLS)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Сбросить</span>
                </Button>
              )}
            </div>

            {visibleHistory.length > 0 ? (
              <ul className="min-h-0 max-h-[420px] flex-1 divide-y divide-border overflow-y-auto pr-1">
                {visibleHistory.map((item) => {
                  const competitionLabel = getAttemptCompetitionLabel(item);
                  const hasTitle = Boolean(item.competitionId && item.competitionTitle?.trim());

                  return (
                    <li
                      key={item.attemptId}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="break-words text-sm font-semibold text-foreground">
                          {item.challengeTitle}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                          <span className="tabular-nums">
                            {new Date(item.submittedAt).toLocaleString("ru-RU")}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={cn(hasTitle && "font-medium text-foreground/80")}>
                            {competitionLabel}
                          </span>
                          {item.testCompetition && (
                            <Badge tone="warning" className="min-h-0 px-1.5 py-0 leading-4">
                              Тестовое
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">
                        {item.correct ? (
                          <Badge tone="success" className="tabular-nums">
                            +{item.earnedPoints}
                          </Badge>
                        ) : (
                          <Badge tone="danger">Неверно</Badge>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                По выбранным фильтрам сабмитов нет.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Нет отправленных флагов или решений.</p>
        )}
      </div>
    </Card>
  );
};
