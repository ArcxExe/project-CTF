import { getCompetitionWindowState, parseCompetitionDate } from "@/shared/lib/competitionWindow";
import type { Competition } from "@/shared/types/competition";
import type { Group } from "@/shared/types/education";

export type CompetitionStatusFilter = "all" | "active" | "draft" | "completed";
export type CompetitionScopeFilter = "any" | "ALL" | "TARGETED";
export type CompetitionWindowFilter = "any" | "open" | "not_started" | "ended" | "closed";
export type CompetitionSortKey =
  | "status_active_first"
  | "start_desc"
  | "start_asc"
  | "end_asc"
  | "created_desc"
  | "title_asc"
  | "tasks_desc";

export interface CompetitionFilterState {
  status: CompetitionStatusFilter;
  scope: CompetitionScopeFilter;
  streamId: string;
  groupId: string;
  windowState: CompetitionWindowFilter;
  search: string;
  sortBy: CompetitionSortKey;
}

export const DEFAULT_COMPETITION_FILTERS: CompetitionFilterState = {
  status: "all",
  scope: "any",
  streamId: "",
  groupId: "",
  windowState: "any",
  search: "",
  sortBy: "status_active_first",
};

export const COMPETITION_STATUS_ORDER = ["all", "active", "draft", "completed"] as const;

export const COMPETITION_STATUS_FILTER_LABELS: Record<CompetitionStatusFilter, string> = {
  all: "Все",
  active: "Активно",
  draft: "Черновик",
  completed: "Завершено",
};

export const COMPETITION_SCOPE_OPTIONS: ReadonlyArray<{
  value: CompetitionScopeFilter;
  label: string;
}> = [
  { value: "any", label: "Доступ: любой" },
  { value: "ALL", label: "Для всех" },
  { value: "TARGETED", label: "Только адресные" },
];

export const COMPETITION_WINDOW_OPTIONS: ReadonlyArray<{
  value: CompetitionWindowFilter;
  label: string;
}> = [
  { value: "any", label: "Окно сдачи: любое" },
  { value: "open", label: "Открыто сейчас" },
  { value: "not_started", label: "Ожидает старта" },
  { value: "ended", label: "Срок истёк" },
  { value: "closed", label: "Закрыто" },
];

export const COMPETITION_SORT_OPTIONS: ReadonlyArray<{
  value: CompetitionSortKey;
  label: string;
}> = [
  { value: "status_active_first", label: "Сортировка: сначала активные" },
  { value: "start_desc", label: "Старт: сначала новые" },
  { value: "start_asc", label: "Старт: сначала ранние" },
  { value: "end_asc", label: "Финиш: ближайший дедлайн" },
  { value: "created_desc", label: "Создано: сначала новые" },
  { value: "title_asc", label: "Название: А → Я" },
  { value: "tasks_desc", label: "Заданий CTF: больше → меньше" },
];

export const normalizeCompetitionStatus = (
  status: Competition["status"],
): Exclude<CompetitionStatusFilter, "all"> => {
  if (status === "active" || status === "published") {
    return "active";
  }
  if (status === "draft") {
    return "draft";
  }
  return "completed";
};

export const getCompetitionStatusCounts = (
  items: readonly Competition[],
): Record<CompetitionStatusFilter, number> => {
  const counts: Record<CompetitionStatusFilter, number> = {
    all: items.length,
    active: 0,
    draft: 0,
    completed: 0,
  };
  for (const item of items) {
    const key = normalizeCompetitionStatus(item.status);
    counts[key] += 1;
  }
  return counts;
};

export const getCompetitionTasksCount = (competition: Competition): number =>
  competition.tasksCount ?? competition.taskIds?.length ?? competition.tasks?.length ?? 0;

export const getCompetitionWindowCategory = (
  competition: Pick<Competition, "status" | "startsAt" | "endsAt">,
  now: Date = new Date(),
): Exclude<CompetitionWindowFilter, "any"> => {
  const { isActiveStatus, isEnded, isNotStarted } = getCompetitionWindowState(competition, now);
  if (!isActiveStatus) {
    return "closed";
  }
  if (isEnded) {
    return "ended";
  }
  if (isNotStarted) {
    return "not_started";
  }
  return "open";
};

const buildGroupMap = (groups: readonly Group[]): Map<string, Group> =>
  new Map(groups.map((group) => [group.id, group]));

/**
 * Mirrors backend AudienceScope.isVisibleToStudentByIds:
 * - ALL competitions are visible to every group
 * - Explicitly targeted groups are visible
 * - Targeted streams are visible unless narrowed by explicit child group targets in that stream
 */
export const isCompetitionVisibleToGroup = (
  competition: Competition,
  groupId: string,
  groups: readonly Group[],
  groupMap: Map<string, Group> = buildGroupMap(groups),
): boolean => {
  if ((competition.visibilityScope ?? "ALL") === "ALL") {
    return true;
  }
  const targetGroupIds = competition.targetGroupIds ?? [];
  if (targetGroupIds.includes(groupId)) {
    return true;
  }
  const group = groupMap.get(groupId);
  const targetFlowIds = competition.targetFlowIds ?? [];
  if (group?.streamId && targetFlowIds.includes(group.streamId)) {
    const narrowedFlowIds = new Set<string>();
    for (const targetGroupId of targetGroupIds) {
      const targetStreamId = groupMap.get(targetGroupId)?.streamId;
      if (targetStreamId) {
        narrowedFlowIds.add(targetStreamId);
      }
    }
    return !narrowedFlowIds.has(group.streamId);
  }
  return false;
};

export const isCompetitionVisibleToStream = (
  competition: Competition,
  streamId: string,
  groups: readonly Group[],
  groupMap: Map<string, Group> = buildGroupMap(groups),
): boolean => {
  if ((competition.visibilityScope ?? "ALL") === "ALL") {
    return true;
  }
  if ((competition.targetFlowIds ?? []).includes(streamId)) {
    return true;
  }
  return (competition.targetGroupIds ?? []).some(
    (targetGroupId) => groupMap.get(targetGroupId)?.streamId === streamId,
  );
};

export const hasActiveCompetitionFilters = (filters: CompetitionFilterState): boolean =>
  filters.status !== DEFAULT_COMPETITION_FILTERS.status ||
  filters.scope !== DEFAULT_COMPETITION_FILTERS.scope ||
  filters.streamId !== "" ||
  filters.groupId !== "" ||
  filters.windowState !== DEFAULT_COMPETITION_FILTERS.windowState ||
  filters.search.trim() !== "" ||
  filters.sortBy !== DEFAULT_COMPETITION_FILTERS.sortBy;

const STATUS_RANK: Record<Exclude<CompetitionStatusFilter, "all">, number> = {
  active: 0,
  draft: 1,
  completed: 2,
};

const toTimestamp = (value: string | null | undefined): number | null => {
  const parsed = parseCompetitionDate(value);
  return parsed ? parsed.getTime() : null;
};

const compareNullableTimestamps = (
  a: number | null,
  b: number | null,
  direction: "asc" | "desc",
): number => {
  if (a === null && b === null) {
    return 0;
  }
  if (a === null) {
    return 1;
  }
  if (b === null) {
    return -1;
  }
  return direction === "asc" ? a - b : b - a;
};

const compareTitle = (a: Competition, b: Competition): number =>
  a.title.trim().localeCompare(b.title.trim(), "ru", { sensitivity: "base" }) ||
  a.id.localeCompare(b.id);

export const filterAndSortCompetitions = (
  items: readonly Competition[],
  filters: CompetitionFilterState,
  groups: readonly Group[],
  now: Date = new Date(),
): Competition[] => {
  const query = filters.search.trim().toLowerCase();
  const groupMap = buildGroupMap(groups);

  const filtered = items.filter((item) => {
    if (filters.status !== "all" && normalizeCompetitionStatus(item.status) !== filters.status) {
      return false;
    }
    if (filters.scope !== "any" && (item.visibilityScope ?? "ALL") !== filters.scope) {
      return false;
    }
    if (filters.groupId) {
      if (!isCompetitionVisibleToGroup(item, filters.groupId, groups, groupMap)) {
        return false;
      }
    } else if (filters.streamId) {
      if (!isCompetitionVisibleToStream(item, filters.streamId, groups, groupMap)) {
        return false;
      }
    }
    if (
      filters.windowState !== "any" &&
      getCompetitionWindowCategory(item, now) !== filters.windowState
    ) {
      return false;
    }
    if (query) {
      const haystack = [
        item.title,
        item.description ?? "",
        ...(item.targetGroupNames ?? []),
        ...(item.targetFlowNames ?? []),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "status_active_first": {
        const rankDiff =
          STATUS_RANK[normalizeCompetitionStatus(a.status)] -
          STATUS_RANK[normalizeCompetitionStatus(b.status)];
        if (rankDiff !== 0) {
          return rankDiff;
        }
        const startDiff = compareNullableTimestamps(
          toTimestamp(a.startsAt) ?? toTimestamp(a.createdAt),
          toTimestamp(b.startsAt) ?? toTimestamp(b.createdAt),
          "desc",
        );
        return startDiff !== 0 ? startDiff : compareTitle(a, b);
      }
      case "start_desc": {
        const startDiff = compareNullableTimestamps(
          toTimestamp(a.startsAt),
          toTimestamp(b.startsAt),
          "desc",
        );
        if (startDiff !== 0) {
          return startDiff;
        }
        const createdDiff = compareNullableTimestamps(
          toTimestamp(a.createdAt),
          toTimestamp(b.createdAt),
          "desc",
        );
        return createdDiff !== 0 ? createdDiff : compareTitle(a, b);
      }
      case "start_asc": {
        const startDiff = compareNullableTimestamps(
          toTimestamp(a.startsAt),
          toTimestamp(b.startsAt),
          "asc",
        );
        if (startDiff !== 0) {
          return startDiff;
        }
        const createdDiff = compareNullableTimestamps(
          toTimestamp(a.createdAt),
          toTimestamp(b.createdAt),
          "asc",
        );
        return createdDiff !== 0 ? createdDiff : compareTitle(a, b);
      }
      case "end_asc": {
        const endDiff = compareNullableTimestamps(
          toTimestamp(a.endsAt),
          toTimestamp(b.endsAt),
          "asc",
        );
        if (endDiff !== 0) {
          return endDiff;
        }
        const startDiff = compareNullableTimestamps(
          toTimestamp(a.startsAt),
          toTimestamp(b.startsAt),
          "asc",
        );
        return startDiff !== 0 ? startDiff : compareTitle(a, b);
      }
      case "created_desc": {
        const createdDiff = compareNullableTimestamps(
          toTimestamp(a.createdAt),
          toTimestamp(b.createdAt),
          "desc",
        );
        return createdDiff !== 0 ? createdDiff : compareTitle(a, b);
      }
      case "title_asc":
        return compareTitle(a, b);
      case "tasks_desc": {
        const countDiff = getCompetitionTasksCount(b) - getCompetitionTasksCount(a);
        return countDiff !== 0 ? countDiff : compareTitle(a, b);
      }
    }
  });
};
