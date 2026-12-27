import { challengesApi, type Challenge } from "@/shared/api/services/challenges";
import { adminCompetitionsApi, competitionsApi } from "@/shared/api/services/competitions";
import { groupsApi } from "@/shared/api/services/groups";
import { studentsApi } from "@/shared/api/services/students";
import type { Competition } from "@/shared/types/competition";
import type { Group, Student } from "@/shared/types/education";
import type { CommandItem, SearchIndexSnapshot } from "./commandPaletteTypes";

export const SEARCH_INDEX_TTL_MS = 60_000;

export interface SearchIndexScope {
  userId: string;
  role: "admin" | "participant";
}

const COMPETITION_STATUS_LABELS: Record<Competition["status"], string> = {
  draft: "Черновик",
  published: "Опубликовано",
  archived: "Архив",
  active: "Активно",
  completed: "Завершено",
};

export const mapStudentToCommandItem = (student: Student): CommandItem => {
  const query = student.fullName?.trim() || student.studentCode?.trim() || student.nickname?.trim() || "";
  const subtitle = [student.group, student.studentCode || student.nickname]
    .filter(Boolean)
    .join(" • ");
  const keywords = [
    student.studentCode,
    student.nickname,
    student.email,
    student.stream,
    student.group,
    student.tokenInfo ?? undefined,
  ].filter((value): value is string => Boolean(value && value.trim()));

  return {
    id: `student:${student.id}`,
    category: "student",
    title: student.fullName || query || "Студент",
    subtitle: subtitle || undefined,
    keywords,
    to: `/admin/students?search=${encodeURIComponent(query)}`,
  };
};

export const mapGroupToCommandItem = (group: Group): CommandItem => ({
  id: `group:${group.id}`,
  category: "group",
  title: group.name,
  to: `/admin/groups?search=${encodeURIComponent(group.name)}`,
});

export const mapCompetitionToCommandItem = (
  competition: Competition,
  role: "admin" | "participant",
): CommandItem => ({
  id: `competition:${competition.id}`,
  category: "competition",
  title: competition.title,
  subtitle: COMPETITION_STATUS_LABELS[competition.status] ?? competition.status,
  to:
    role === "admin"
      ? `/admin/competitions?search=${encodeURIComponent(competition.title)}`
      : `/participant/competitions/${encodeURIComponent(competition.id)}`,
});

export const mapTaskToCommandItem = (
  task: Challenge,
  role: "admin" | "participant",
): CommandItem => {
  const subtitleParts =
    role === "admin"
      ? [task.taskCode, task.category, `${task.baseScore} б.`]
      : [task.category, `${task.baseScore} б.`];
  const keywords = [task.taskCode, task.category, task.bankId, task.pool].filter(
    (value): value is string => Boolean(value && value.trim()),
  );

  return {
    id: `task:${task.id}`,
    category: "task",
    title: task.title,
    subtitle: subtitleParts.filter(Boolean).join(" • ") || undefined,
    keywords,
    to:
      role === "admin"
        ? `/admin/tasks?search=${encodeURIComponent(task.title)}`
        : `/participant/tasks/${encodeURIComponent(task.id)}`,
  };
};

let cache: { key: string; snapshot: SearchIndexSnapshot } | null = null;
let inFlight: { key: string; promise: Promise<SearchIndexSnapshot> } | null = null;
let latestRequestId = 0;

export const resetCommandSearchIndexCache = (): void => {
  cache = null;
  inFlight = null;
  latestRequestId = 0;
};

const fetchAdminIndex = async (now: number): Promise<SearchIndexSnapshot> => {
  const [studentsResult, groupsResult, competitionsResult, tasksResult] =
    await Promise.allSettled([
      studentsApi.getAll(),
      groupsApi.getAll(),
      adminCompetitionsApi.getAll(),
      challengesApi.getAll(),
    ]);

  const items: CommandItem[] = [];
  const errors: string[] = [];

  if (studentsResult.status === "fulfilled") {
    items.push(...studentsResult.value.map(mapStudentToCommandItem));
  } else {
    errors.push("Студенты");
  }

  if (groupsResult.status === "fulfilled") {
    items.push(...groupsResult.value.map(mapGroupToCommandItem));
  } else {
    errors.push("Группы");
  }

  if (competitionsResult.status === "fulfilled") {
    items.push(...competitionsResult.value.map((comp) => mapCompetitionToCommandItem(comp, "admin")));
  } else {
    errors.push("Соревнования");
  }

  if (tasksResult.status === "fulfilled") {
    items.push(...tasksResult.value.map((task) => mapTaskToCommandItem(task, "admin")));
  } else {
    errors.push("Задания");
  }

  return { items, errors, loadedAt: now };
};

const fetchParticipantIndex = async (now: number): Promise<SearchIndexSnapshot> => {
  const [competitionsResult, tasksResult] = await Promise.allSettled([
    competitionsApi.getAll({ includeTasks: false }),
    challengesApi.getAll(),
  ]);

  const items: CommandItem[] = [];
  const errors: string[] = [];

  if (competitionsResult.status === "fulfilled") {
    items.push(
      ...competitionsResult.value.map((comp) => mapCompetitionToCommandItem(comp, "participant")),
    );
  } else {
    errors.push("Соревнования");
  }

  if (tasksResult.status === "fulfilled") {
    items.push(...tasksResult.value.map((task) => mapTaskToCommandItem(task, "participant")));
  } else {
    errors.push("Задания");
  }

  return { items, errors, loadedAt: now };
};

export const loadCommandSearchIndex = async (
  scope: SearchIndexScope,
  options?: { force?: boolean; now?: number },
): Promise<SearchIndexSnapshot> => {
  const now = options?.now ?? Date.now();
  const key = `${scope.userId}:${scope.role}`;

  if (!options?.force && cache && cache.key === key && now - cache.snapshot.loadedAt < SEARCH_INDEX_TTL_MS) {
    return cache.snapshot;
  }

  if (!options?.force && inFlight && inFlight.key === key) {
    return inFlight.promise;
  }

  const requestId = latestRequestId + 1;
  latestRequestId = requestId;

  const promise = (scope.role === "admin" ? fetchAdminIndex(now) : fetchParticipantIndex(now))
    .then((snapshot) => {
      const isAllFailed = snapshot.items.length === 0 && snapshot.errors.length > 0;
      if (requestId === latestRequestId && !isAllFailed) {
        cache = { key, snapshot };
      }
      return snapshot;
    })
    .finally(() => {
      if (inFlight && inFlight.promise === promise) {
        inFlight = null;
      }
    });

  inFlight = { key, promise };
  return promise;
};
