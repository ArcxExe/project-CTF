import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, RotateCcw } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { LockedCompetitionGate } from "@/features/ctf/ui/LockedCompetitionGate";
import { attemptsApi } from "@/shared/api/services/attempts";
import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";
import type { Challenge } from "@/shared/api/services/challenges";
import { competitionsApi } from "@/shared/api/services/competitions";
import {
  getCompetitionWindowState,
  parseCompetitionDate,
} from "@/shared/lib/competitionWindow";
import {
  filterAndSortTasks,
  getTaskCategoryKey,
  getTaskCategoryLabel,
  groupTasksByCategory,
  UNCATEGORIZED_KEY,
  type CategoryGroup,
  type CategorySummary,
  type TaskDifficultyFilter,
  type TaskSortOption,
  type TaskStatusFilter,
} from "@/shared/lib/ctfTasks";
import { cn } from "@/shared/lib/cn";
import { stripMarkdown } from "@/shared/lib/markdown";
import type { Competition } from "@/shared/types/competition";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { CollapsibleDescription } from "@/shared/ui/CollapsibleDescription/CollapsibleDescription";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import {
  CompetitionCountdown,
  useCurrentTime,
} from "@/shared/ui/CompetitionCountdown/CompetitionCountdown";
import "./pages.css";

const LANE_PREVIEW_LIMIT = 15;
const GRID_PAGE_SIZE = 36;

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Лёгкая",
  medium: "Средняя",
  hard: "Сложная",
  insane: "Экспертная",
  expert: "Экспертная",
  легкая: "Лёгкая",
  лёгкая: "Лёгкая",
  средняя: "Средняя",
  сложная: "Сложная",
};

const formatDifficultyLabel = (difficulty?: string | null): string => {
  const trimmed = difficulty?.trim();
  if (!trimmed) return "—";
  return DIFFICULTY_LABELS[trimmed.toLowerCase()] ?? trimmed;
};

const formatFailedAttempts = (count: number): string => {
  const mod100 = Math.abs(count) % 100;
  const mod10 = Math.abs(count) % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return `${count} неверных`;
  }
  if (mod10 === 1) {
    return `${count} неверная`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${count} неверные`;
  }
  return `${count} неверных`;
};

interface CtfTaskCardProps {
  task: Challenge;
  isSolved: boolean;
  failedAttemptsCount?: number;
  competitionId?: string;
  activeTopic?: string;
  onSelectCategory?: (categoryKey: string) => void;
}

const CtfTaskCard = ({
  task,
  isSolved,
  failedAttemptsCount = 0,
  competitionId,
  activeTopic,
  onSelectCategory,
}: CtfTaskCardProps) => {
  const categoryText = task.category?.trim() || "Без категории";
  const isFirstBloodLocked = Boolean(task.isFirstBloodOnly && task.firstBloodTaken && !isSolved);
  const showFailedAttempts = !isSolved && !isFirstBloodLocked && failedAttemptsCount > 0;
  const plainDescription = stripMarkdown(task.description);
  const taskParams = new URLSearchParams();
  if (competitionId) taskParams.set("ctf", competitionId);
  if (activeTopic) taskParams.set("topic", activeTopic);
  const taskQuery = taskParams.toString();
  const taskUrl = taskQuery
    ? `/participant/tasks/${task.id}?${taskQuery}`
    : `/participant/tasks/${task.id}`;

  return (
    <Card
      className={cn(
        "flex h-full flex-col",
        isSolved && "border-success",
        showFailedAttempts && "border-warning/60",
      )}
    >
      <div className="flex h-full min-h-[210px] flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {isSolved && <Badge tone="success">✓ Решено</Badge>}
              {showFailedAttempts && (
                <Badge tone="warning" className="tabular-nums">
                  {formatFailedAttempts(failedAttemptsCount)}
                </Badge>
              )}
              {isFirstBloodLocked && <Badge tone="danger">🔒 First Blood занят</Badge>}
              {task.isFirstBloodOnly && !task.firstBloodTaken && !isSolved && (
                <Badge tone="warning">First Blood Only</Badge>
              )}
              {onSelectCategory ? (
                <button
                  type="button"
                  className="inline-flex min-h-[28px] items-center rounded-full border border-border bg-blue-500/[0.12] px-2.5 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onSelectCategory(task.category?.trim() || "__uncategorized__")}
                  title={`Показать все задания темы «${categoryText}»`}
                >
                  {categoryText}
                </button>
              ) : (
                <Badge tone="info">{categoryText}</Badge>
              )}
            </div>
            <strong className="shrink-0 text-sm font-bold text-foreground tabular-nums">
              {task.points} б.
            </strong>
          </div>

          <div className="min-w-0">
            {task.taskCode && (
              <div className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {task.taskCode}
              </div>
            )}
            <h3 className="break-words text-base font-semibold leading-snug text-foreground">
              {task.title}
            </h3>
            <p className="mt-1.5 break-words text-sm leading-relaxed text-muted-foreground">
              {plainDescription.length > 160
                ? `${plainDescription.slice(0, 160).trimEnd()}…`
                : plainDescription || "Описание задания отсутствует."}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
          <span className="truncate">{formatDifficultyLabel(task.difficulty)}</span>
          <Link
            to={taskUrl}
            aria-label={`Открыть задание «${task.title}»`}
            className="inline-flex min-h-[36px] shrink-0 items-center font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showFailedAttempts ? "Продолжить →" : "Открыть →"}
          </Link>
        </div>
      </div>
    </Card>
  );
};

interface CategoryFeedLaneProps {
  group: CategoryGroup;
  solvedIds: ReadonlySet<string>;
  failedAttemptsByTask: ReadonlyMap<string, number>;
  competitionId?: string;
  onSelectCategory: (categoryKey: string) => void;
}

const CategoryFeedLane = ({
  group,
  solvedIds,
  failedAttemptsByTask,
  competitionId,
  onSelectCategory,
}: CategoryFeedLaneProps) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const visibleTasks = group.tasks.slice(0, LANE_PREVIEW_LIMIT);
  const remainingCount = group.tasks.length - visibleTasks.length;
  const allSolved = group.totalCount > 0 && group.solvedCount >= group.totalCount;

  const scrollTrack = (direction: -1 | 1) => {
    trackRef.current?.scrollBy({ left: direction * 640, behavior: "smooth" });
  };

  return (
    <section className="grid min-w-0 gap-3" aria-label={`Тема ${group.label}`}>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold text-foreground">{group.label}</h3>
          <Badge tone={allSolved ? "success" : "neutral"} className="tabular-nums">
            Решено {group.solvedCount} / {group.totalCount}
          </Badge>
          {group.tasks.length !== group.totalCount && (
            <span className="text-xs text-muted-foreground tabular-nums">
              (показано {group.tasks.length})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 md:inline-flex">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => scrollTrack(-1)}
              aria-label={`Прокрутить ленту «${group.label}» влево`}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => scrollTrack(1)}
              aria-label={`Прокрутить ленту «${group.label}» вправо`}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onSelectCategory(group.key)}>
            Все задания ({group.tasks.length}) →
          </Button>
        </div>
      </div>

      <div ref={trackRef} className="ctf-category-feed">
        {visibleTasks.map((task) => (
          <div key={task.id} className="ctf-category-feed__item">
            <CtfTaskCard
              task={task}
              isSolved={solvedIds.has(task.id)}
              failedAttemptsCount={failedAttemptsByTask.get(task.id) ?? 0}
              competitionId={competitionId}
              onSelectCategory={onSelectCategory}
            />
          </div>
        ))}

        {remainingCount > 0 && (
          <div className="ctf-category-feed__item">
            <Card className="flex min-h-[210px] items-center justify-center border-dashed">
              <div className="grid justify-items-center gap-3 text-center">
                <span className="text-xs text-muted-foreground">
                  В ленте показаны первые {LANE_PREVIEW_LIMIT}
                </span>
                <strong className="text-sm font-semibold text-foreground">
                  Ещё {remainingCount} задач в теме «{group.label}»
                </strong>
                <Button size="sm" onClick={() => onSelectCategory(group.key)}>
                  Открыть всю тему
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </section>
  );
};

const isTaskStatusFilter = (value: string | null): value is TaskStatusFilter =>
  value === "all" || value === "unsolved" || value === "solved";

const isTaskDifficultyFilter = (value: string | null): value is TaskDifficultyFilter =>
  value === "all" || value === "easy" || value === "medium" || value === "hard";

const isTaskSortOption = (value: string | null): value is TaskSortOption =>
  value === "default" ||
  value === "difficulty-asc" ||
  value === "difficulty-desc" ||
  value === "points-asc" ||
  value === "points-desc";

export const ParticipantCtfPage = () => {
  const { push } = useToastStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [history, setHistory] = useState<AttemptHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visibleGridCount, setVisibleGridCount] = useState(GRID_PAGE_SIZE);

  const selectedCompetitionParam = searchParams.get("ctf") ?? "";
  const selectedCategory = searchParams.get("topic") ?? "";
  const searchQuery = searchParams.get("q") ?? "";
  const statusParam = searchParams.get("status");
  const statusFilter: TaskStatusFilter = isTaskStatusFilter(statusParam) ? statusParam : "all";
  const difficultyParam = searchParams.get("difficulty");
  const difficultyFilter: TaskDifficultyFilter = isTaskDifficultyFilter(difficultyParam)
    ? difficultyParam
    : "all";
  const sortParam = searchParams.get("sort");
  const sortBy: TaskSortOption = isTaskSortOption(sortParam) ? sortParam : "default";

  const updateSearchParam = useCallback(
    (key: string, value: string, defaultValue = "") => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value && value !== defaultValue) {
            next.set(key, value);
          } else {
            next.delete(key);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setSelectedCompetitionId = useCallback(
    (competitionId: string) => updateSearchParam("ctf", competitionId),
    [updateSearchParam],
  );

  const setSelectedCategory = useCallback(
    (categoryKey: string) => updateSearchParam("topic", categoryKey),
    [updateSearchParam],
  );

  const setSearchQuery = useCallback(
    (value: string) => updateSearchParam("q", value),
    [updateSearchParam],
  );

  const setStatusFilter = useCallback(
    (value: TaskStatusFilter) => updateSearchParam("status", value, "all"),
    [updateSearchParam],
  );

  const setDifficultyFilter = useCallback(
    (value: TaskDifficultyFilter) => updateSearchParam("difficulty", value, "all"),
    [updateSearchParam],
  );

  const setSortBy = useCallback(
    (value: TaskSortOption) => updateSearchParam("sort", value, "default"),
    [updateSearchParam],
  );

  useEffect(() => {
    setVisibleGridCount(GRID_PAGE_SIZE);
  }, [
    selectedCompetitionParam,
    selectedCategory,
    searchQuery,
    statusFilter,
    difficultyFilter,
    sortBy,
  ]);

  const loadCtfData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [compRows, historyRows] = await Promise.all([
        competitionsApi.getAll(),
        attemptsApi.getHistory(),
      ]);
      setCompetitions(compRows);
      setHistory(historyRows);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Не удалось загрузить данные соревнований";
      setLoadError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadCtfData();
  }, [loadCtfData]);

  const solvedIdsByCompetition = useMemo(() => {
    const byComp = new Map<string, Set<string>>();
    const legacy = new Set<string>();
    for (const entry of history) {
      const challengeId = entry.challengeId || (entry as { taskId?: string }).taskId;
      const isCorrect = Boolean(entry.correct ?? (entry as { isCorrect?: boolean }).isCorrect);
      if (!challengeId || !isCorrect) {
        continue;
      }
      if (entry.competitionId) {
        let compSet = byComp.get(entry.competitionId);
        if (!compSet) {
          compSet = new Set<string>();
          byComp.set(entry.competitionId, compSet);
        }
        compSet.add(challengeId);
      } else if (!entry.testCompetition) {
        legacy.add(challengeId);
      }
    }
    return { byComp, legacy };
  }, [history]);

  const getSolvedIdsForCompetition = useCallback(
    (competitionId: string, testMode = false): Set<string> => {
      const set = new Set<string>(testMode ? [] : solvedIdsByCompetition.legacy);
      const compSet = solvedIdsByCompetition.byComp.get(competitionId);
      if (compSet) {
        for (const id of compSet) {
          set.add(id);
        }
      }
      return set;
    },
    [solvedIdsByCompetition],
  );

  const failedAttemptsByCompetition = useMemo(() => {
    const byComp = new Map<string, Map<string, number>>();
    const legacy = new Map<string, number>();
    for (const entry of history) {
      const challengeId = entry.challengeId || (entry as { taskId?: string }).taskId;
      const isCorrect = Boolean(entry.correct ?? (entry as { isCorrect?: boolean }).isCorrect);
      if (!challengeId || isCorrect) {
        continue;
      }
      if (entry.competitionId) {
        let compMap = byComp.get(entry.competitionId);
        if (!compMap) {
          compMap = new Map<string, number>();
          byComp.set(entry.competitionId, compMap);
        }
        compMap.set(challengeId, (compMap.get(challengeId) ?? 0) + 1);
      } else if (!entry.testCompetition) {
        legacy.set(challengeId, (legacy.get(challengeId) ?? 0) + 1);
      }
    }
    return { byComp, legacy };
  }, [history]);

  const getFailedAttemptsForCompetition = useCallback(
    (competitionId: string, testMode = false): Map<string, number> => {
      const map = new Map<string, number>(testMode ? [] : failedAttemptsByCompetition.legacy);
      const compMap = failedAttemptsByCompetition.byComp.get(competitionId);
      if (compMap) {
        for (const [id, count] of compMap) {
          map.set(id, (map.get(id) ?? 0) + count);
        }
      }
      return map;
    },
    [failedAttemptsByCompetition],
  );

  const activeCompetitions = useMemo(() => {
    const now = new Date();
    return competitions.filter((comp) => getCompetitionWindowState(comp, now).isWindowOpen);
  }, [competitions]);

  const selectableCompetitions = useMemo(
    () =>
      activeCompetitions.filter(
        (comp) => (comp.tasks?.length ?? 0) > 0 || Boolean(comp.accessLocked),
      ),
    [activeCompetitions],
  );

  const selectedCompetitionId = useMemo(() => {
    if (
      selectableCompetitions.length > 1 &&
      selectedCompetitionParam &&
      selectableCompetitions.some((comp) => comp.id === selectedCompetitionParam)
    ) {
      return selectedCompetitionParam;
    }
    return "";
  }, [selectableCompetitions, selectedCompetitionParam]);

  const scopedCompetitions = useMemo(
    () =>
      selectedCompetitionId
        ? selectableCompetitions.filter((comp) => comp.id === selectedCompetitionId)
        : selectableCompetitions,
    [selectableCompetitions, selectedCompetitionId],
  );

  const unlockedSelectableCompetitions = useMemo(
    () => selectableCompetitions.filter((comp) => !comp.accessLocked),
    [selectableCompetitions],
  );

  const unlockedScopedCompetitions = useMemo(
    () => scopedCompetitions.filter((comp) => !comp.accessLocked),
    [scopedCompetitions],
  );

  const lockedScopedCompetitions = useMemo(
    () => scopedCompetitions.filter((comp) => Boolean(comp.accessLocked)),
    [scopedCompetitions],
  );

  const hasTimedActiveCompetitions = useMemo(
    () => scopedCompetitions.some((comp) => parseCompetitionDate(comp.endsAt) !== null),
    [scopedCompetitions],
  );
  const nowMs = useCurrentTime(hasTimedActiveCompetitions);

  const allActiveTasks = useMemo(
    () => unlockedSelectableCompetitions.flatMap((comp) => comp.tasks ?? []),
    [unlockedSelectableCompetitions],
  );

  const allActiveSolvedCount = useMemo(
    () =>
      unlockedSelectableCompetitions.reduce((sum, comp) => {
        const compSolved = getSolvedIdsForCompetition(comp.id, Boolean(comp.testMode));
        return sum + (comp.tasks ?? []).filter((task) => compSolved.has(task.id)).length;
      }, 0),
    [unlockedSelectableCompetitions, getSolvedIdsForCompetition],
  );

  const scopedTasks = useMemo(
    () => unlockedScopedCompetitions.flatMap((comp) => comp.tasks ?? []),
    [unlockedScopedCompetitions],
  );

  const categorySummaries = useMemo<CategorySummary[]>(() => {
    const map = new Map<string, { total: number; solved: number }>();
    for (const comp of unlockedScopedCompetitions) {
      const compSolved = getSolvedIdsForCompetition(comp.id, Boolean(comp.testMode));
      for (const task of comp.tasks ?? []) {
        const key = getTaskCategoryKey(task);
        const current = map.get(key) ?? { total: 0, solved: 0 };
        current.total += 1;
        if (compSolved.has(task.id)) {
          current.solved += 1;
        }
        map.set(key, current);
      }
    }
    return Array.from(map.entries())
      .sort(([keyA], [keyB]) => {
        if (keyA === keyB) return 0;
        if (keyA === UNCATEGORIZED_KEY) return 1;
        if (keyB === UNCATEGORIZED_KEY) return -1;
        return keyA.localeCompare(keyB, "ru", { sensitivity: "base" });
      })
      .map(([key, counts]) => ({
        key,
        label: getTaskCategoryLabel(key),
        total: counts.total,
        solved: counts.solved,
      }));
  }, [unlockedScopedCompetitions, getSolvedIdsForCompetition]);

  const effectiveSelectedCategory = useMemo(() => {
    if (!selectedCategory) {
      return "";
    }
    return categorySummaries.some((cat) => cat.key === selectedCategory) ? selectedCategory : "";
  }, [categorySummaries, selectedCategory]);

  const totalSolvedCount = useMemo(
    () =>
      unlockedScopedCompetitions.reduce((sum, comp) => {
        const compSolved = getSolvedIdsForCompetition(comp.id, Boolean(comp.testMode));
        return sum + (comp.tasks ?? []).filter((task) => compSolved.has(task.id)).length;
      }, 0),
    [unlockedScopedCompetitions, getSolvedIdsForCompetition],
  );

  const competitionViews = useMemo(() => {
    return unlockedScopedCompetitions
      .map((comp) => {
        const compTasks = comp.tasks ?? [];
        const compSolvedIds = getSolvedIdsForCompetition(comp.id, Boolean(comp.testMode));
        const compFailedAttempts = getFailedAttemptsForCompetition(comp.id, Boolean(comp.testMode));
        const filteredTasks = filterAndSortTasks(compTasks, {
          categoryKey: effectiveSelectedCategory,
          searchQuery,
          statusFilter,
          difficultyFilter,
          sortBy,
          solvedIds: compSolvedIds,
        });

        const categoryGroups = effectiveSelectedCategory
          ? []
          : groupTasksByCategory(filteredTasks, compTasks, compSolvedIds);

        return {
          competition: comp,
          compSolvedIds,
          compFailedAttempts,
          allTasksCount: compTasks.length,
          filteredTasks,
          categoryGroups,
        };
      })
      .filter((view) => view.filteredTasks.length > 0);
  }, [
    unlockedScopedCompetitions,
    getSolvedIdsForCompetition,
    getFailedAttemptsForCompetition,
    effectiveSelectedCategory,
    searchQuery,
    statusFilter,
    difficultyFilter,
    sortBy,
  ]);

  const hasActiveFilters =
    Boolean(selectedCompetitionId) ||
    Boolean(effectiveSelectedCategory) ||
    Boolean(searchQuery.trim()) ||
    statusFilter !== "all" ||
    difficultyFilter !== "all" ||
    sortBy !== "default";

  const resetAllFilters = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("ctf");
        next.delete("topic");
        next.delete("q");
        next.delete("status");
        next.delete("difficulty");
        next.delete("sort");
        return next;
      },
      { replace: true },
    );
  };

  if (isLoading) {
    return <Loader label="Загружаем задания..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <PageHeader title="CTF" subtitle="Активные соревнования и задания" />
        <ErrorState
          title="Не удалось загрузить соревнования"
          message={loadError}
          onRetry={() => void loadCtfData()}
          homeTo="/participant"
        />
      </div>
    );
  }

  const hasAnyActiveContent = selectableCompetitions.length > 0;
  const totalMatchingTasks = competitionViews.reduce(
    (sum, view) => sum + view.filteredTasks.length,
    0,
  );
  const selectedCategorySummary = categorySummaries.find(
    (c) => c.key === effectiveSelectedCategory,
  );

  const renderCompetitionSelector = () => (
    <div
      className="ctf-topic-ribbon"
      role="tablist"
      aria-label="Выбор соревнования CTF"
    >
      <button
        type="button"
        role="tab"
        aria-selected={selectedCompetitionId === ""}
        className={cn(
          "ctf-topic-chip",
          selectedCompetitionId === "" && "ctf-topic-chip--active",
        )}
        onClick={() => setSelectedCompetitionId("")}
      >
        <span>Все CTF</span>
        <span className="ctf-topic-chip__count tabular-nums">
          {allActiveSolvedCount}/{allActiveTasks.length}
        </span>
      </button>

      {selectableCompetitions.map((comp) => {
        const isLocked = Boolean(comp.accessLocked);
        const compTasks = comp.tasks ?? [];
        const compSolvedIds = getSolvedIdsForCompetition(comp.id, Boolean(comp.testMode));
        const compSolved = isLocked
          ? 0
          : compTasks.filter((task) => compSolvedIds.has(task.id)).length;
        const isActive = selectedCompetitionId === comp.id;
        const isCompleted = !isLocked && compTasks.length > 0 && compSolved >= compTasks.length;

        return (
          <button
            key={comp.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={cn(
              "ctf-topic-chip",
              isActive && "ctf-topic-chip--active",
              isCompleted && !isActive && "ctf-topic-chip--completed",
            )}
            onClick={() => setSelectedCompetitionId(isActive ? "" : comp.id)}
          >
            {isLocked && <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>
              {isCompleted ? "✓ " : ""}
              {comp.title}
              {comp.testMode ? " (тестовое)" : ""}
            </span>
            <span className="ctf-topic-chip__count tabular-nums">
              {isLocked ? "Закрыто" : `${compSolved}/${compTasks.length}`}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Страница CTF"
        subtitle="Выбирайте нужную тему или просматривайте ленты заданий по категориям."
        actions={
          scopedTasks.length > 0 ? (
            <Badge tone="info" className="tabular-nums">
              Решено {totalSolvedCount} из {scopedTasks.length}
            </Badge>
          ) : lockedScopedCompetitions.length > 0 ? (
            <Badge tone="warning">Требуется допуск</Badge>
          ) : undefined
        }
      />

      {hasAnyActiveContent ? (
        <>
          {unlockedScopedCompetitions.length > 0 ? (
            <Card className="grid gap-4">
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(220px,1.4fr)_auto_minmax(190px,0.8fr)] lg:items-end">
                <div className="min-w-0">
                  <Input
                    label="Поиск заданий"
                    placeholder="Название, код или тема..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>

                <div className="ui-field min-w-0">
                  <span className="ui-field__label">Статус</span>
                  <div
                    className="grid w-full grid-cols-3 gap-1 rounded-sm border border-border bg-muted p-1 lg:inline-flex lg:w-auto lg:items-center"
                    role="group"
                    aria-label="Фильтр по статусу"
                  >
                    {(
                      [
                        { value: "all", label: "Все" },
                        { value: "unsolved", label: "Нерешённые" },
                        { value: "solved", label: "Решённые" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={statusFilter === item.value}
                        className={cn(
                          "min-h-[40px] rounded-[8px] px-2.5 text-center text-xs font-semibold transition-colors sm:min-h-[38px] sm:px-3 sm:text-sm",
                          statusFilter === item.value
                            ? "bg-surface text-foreground shadow-soft"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setStatusFilter(item.value)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Сортировка</span>
                  <select
                    className="ui-input"
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value as TaskSortOption)}
                  >
                    <option value="default">По умолчанию</option>
                    <option value="difficulty-asc">Сначала легче</option>
                    <option value="difficulty-desc">Сначала сложнее</option>
                    <option value="points-asc">Баллы: по возрастанию</option>
                    <option value="points-desc">Баллы: по убыванию</option>
                  </select>
                </label>
              </div>

              <div className="ui-field min-w-0">
                <span className="ui-field__label">Сложность</span>
                <div
                  className="grid w-full grid-cols-2 gap-1 rounded-sm border border-border bg-muted p-1 sm:inline-flex sm:w-auto sm:items-center"
                  role="group"
                  aria-label="Фильтр по сложности"
                >
                  {(
                    [
                      { value: "all", label: "Все" },
                      { value: "easy", label: "Лёгкая" },
                      { value: "medium", label: "Средняя" },
                      { value: "hard", label: "Сложная" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={difficultyFilter === item.value}
                      className={cn(
                        "min-h-[38px] rounded-[8px] px-2.5 text-center text-xs font-semibold transition-colors sm:px-3 sm:text-sm",
                        difficultyFilter === item.value
                          ? "bg-surface text-foreground shadow-soft"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      onClick={() => setDifficultyFilter(item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectableCompetitions.length > 1 && (
                <div className="grid min-w-0 gap-2.5 border-t border-border pt-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="ui-field__label tabular-nums">
                      Соревнования ({selectableCompetitions.length})
                    </span>
                  </div>
                  {renderCompetitionSelector()}
                </div>
              )}

              <div className="grid min-w-0 gap-2.5 border-t border-border pt-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="ui-field__label tabular-nums">
                    Темы ({categorySummaries.length})
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={resetAllFilters}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Сбросить фильтры</span>
                    </button>
                  )}
                </div>

                <div
                  className="ctf-topic-ribbon"
                  role="tablist"
                  aria-label="Выбор темы заданий"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveSelectedCategory === ""}
                    className={cn(
                      "ctf-topic-chip",
                      effectiveSelectedCategory === "" && "ctf-topic-chip--active",
                    )}
                    onClick={() => setSelectedCategory("")}
                  >
                    <span>Все темы</span>
                    <span className="ctf-topic-chip__count tabular-nums">
                      {totalSolvedCount}/{scopedTasks.length}
                    </span>
                  </button>

                  {categorySummaries.map((cat) => {
                    const isActive = effectiveSelectedCategory === cat.key;
                    const isCompleted = cat.total > 0 && cat.solved >= cat.total;

                    return (
                      <button
                        key={cat.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={cn(
                          "ctf-topic-chip",
                          isActive && "ctf-topic-chip--active",
                          isCompleted && !isActive && "ctf-topic-chip--completed",
                        )}
                        onClick={() => setSelectedCategory(isActive ? "" : cat.key)}
                      >
                        <span>
                          {isCompleted ? "✓ " : ""}
                          {cat.label}
                        </span>
                        <span className="ctf-topic-chip__count tabular-nums">
                          {cat.solved}/{cat.total}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>
          ) : selectableCompetitions.length > 1 ? (
            <Card className="grid min-w-0 gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="ui-field__label tabular-nums">
                  Соревнования ({selectableCompetitions.length})
                </span>
              </div>
              {renderCompetitionSelector()}
            </Card>
          ) : null}

          {effectiveSelectedCategory && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="secondary" onClick={() => setSelectedCategory("")}>
                  ← Все темы
                </Button>
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-foreground sm:text-xl">
                    {getTaskCategoryLabel(effectiveSelectedCategory)}
                  </h2>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {selectedCategorySummary
                      ? `Решено ${selectedCategorySummary.solved} из ${selectedCategorySummary.total} · найдено ${totalMatchingTasks}`
                      : `Найдено заданий: ${totalMatchingTasks}`}
                  </span>
                </div>
              </div>
            </div>
          )}

          {competitionViews.length > 0 ? (
            <div className="space-y-8">
              {competitionViews.map(
                ({ competition, compSolvedIds, compFailedAttempts, filteredTasks, categoryGroups }) => {
                const endDate = parseCompetitionDate(competition.endsAt);

                return (
                <div key={competition.id} className="min-w-0 space-y-5">
                  <div className="flex flex-col items-start justify-between gap-2 border-b border-border pb-3 sm:flex-row sm:items-end">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-foreground">{competition.title}</h2>
                        {competition.testMode && (
                          <Badge tone="warning">Тестовое CTF</Badge>
                        )}
                      </div>
                      {competition.testMode && (
                        <p className="mt-1 text-xs font-medium text-warning">
                          Тестовое CTF: баллы условные и не учитываются в общем рейтинге, ведомости и играх.
                        </p>
                      )}
                      <CollapsibleDescription
                        className="mt-1"
                        storageKey={competition.id}
                        content={competition.description}
                        compact
                      />
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {endDate && (
                        <CompetitionCountdown
                          targetDate={endDate}
                          mode="until-end"
                          nowMs={nowMs}
                          variant="compact"
                        />
                      )}
                      <Badge tone="neutral" className="shrink-0 tabular-nums">
                        {filteredTasks.length} заданий
                      </Badge>
                    </div>
                  </div>

                  {effectiveSelectedCategory ? (
                    <>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {filteredTasks.slice(0, visibleGridCount).map((task) => (
                          <CtfTaskCard
                            key={task.id}
                            task={task}
                            isSolved={compSolvedIds.has(task.id)}
                            failedAttemptsCount={compFailedAttempts.get(task.id) ?? 0}
                            competitionId={competition.id}
                            activeTopic={effectiveSelectedCategory}
                          />
                        ))}
                      </div>

                      {filteredTasks.length > visibleGridCount && (
                        <div className="flex flex-col items-stretch justify-center gap-2 py-2 sm:flex-row sm:flex-wrap sm:items-center">
                          <Button
                            variant="secondary"
                            className="w-full sm:w-auto"
                            onClick={() =>
                              setVisibleGridCount((prev) => prev + GRID_PAGE_SIZE)
                            }
                          >
                            Показать ещё (осталось {filteredTasks.length - visibleGridCount})
                          </Button>
                          <Button
                            variant="ghost"
                            className="w-full sm:w-auto"
                            onClick={() => setVisibleGridCount(filteredTasks.length)}
                          >
                            Показать все ({filteredTasks.length})
                          </Button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="grid min-w-0 gap-6">
                      {categoryGroups.map((group) => (
                        <CategoryFeedLane
                          key={group.key}
                          group={group}
                          solvedIds={compSolvedIds}
                          failedAttemptsByTask={compFailedAttempts}
                          competitionId={competition.id}
                          onSelectCategory={setSelectedCategory}
                        />
                      ))}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          ) : unlockedScopedCompetitions.length > 0 ? (
            <Card>
              <div className="flex flex-col items-center gap-3 py-5 text-center">
                <p className="text-sm text-muted-foreground">
                  По выбранным фильтрам задания не найдены.
                </p>
                <Button variant="secondary" onClick={resetAllFilters}>
                  Показать все темы
                </Button>
              </div>
            </Card>
          ) : null}

          {lockedScopedCompetitions.length > 0 && (
            <div className="space-y-6">
              {lockedScopedCompetitions.map((competition) => (
                <LockedCompetitionGate
                  key={competition.id}
                  competition={competition}
                  nowMs={nowMs}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <Card>
          <p className="text-sm text-muted-foreground">
            Нет активных соревнований или заданий в данный момент.
          </p>
        </Card>
      )}
    </div>
  );
};
