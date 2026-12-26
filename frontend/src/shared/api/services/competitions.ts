import { apiRequest } from "@/shared/api/client";
import type { Competition, RequiredTestAccess, VisibilityScope } from "@/shared/types/competition";
import { toChallenge } from "./challenges";
import type { BackendChallengeResponse } from "./challenges";

/**
 * Matches backend CompetitionResponse (competitions/dto/CompetitionResponse.java).
 * Status enum: DRAFT | ACTIVE | COMPLETED (CompetitionStatus.java).
 */
interface BackendCompetitionResponse {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  status: "DRAFT" | "ACTIVE" | "COMPLETED";
  createdAt: string | null;
  sumTestPoints: boolean;
  leaderboardHidden: boolean;
  testMode?: boolean;
  accessLocked?: boolean;
  requiredTests?: RequiredTestAccess[];
  hiddenStudentIds: string[];
  tasks: BackendChallengeResponse[];
  taskIds?: string[];
  tasksCount?: number;
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetFlowNames?: string[];
  targetGroupIds?: string[];
  targetGroupNames?: string[];
}

/**
 * Matches backend CompetitionRequest (competitions/dto/CompetitionRequest.java).
 */
export interface CompetitionPayload {
  title: string;
  description?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  status: Competition["status"];
  sumTestPoints: boolean;
  leaderboardHidden: boolean;
  testMode?: boolean;
  accessLocked?: boolean;
  requiredTests?: RequiredTestAccess[];
  hiddenStudentIds: string[];
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetGroupIds?: string[];
  taskIds?: string[];
}

export const parseCompetitionDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const getCompetitionWindowState = (
  competition: Pick<Competition, "status" | "startsAt" | "endsAt">,
  now: Date = new Date(),
) => {
  const isActiveStatus = competition.status === "active" || competition.status === "published";
  const startDate = parseCompetitionDate(competition.startsAt);
  const endDate = parseCompetitionDate(competition.endsAt);
  const isNotStarted = startDate !== null && startDate.getTime() > now.getTime();
  const isEnded = endDate !== null && endDate.getTime() < now.getTime();
  const isWindowOpen = isActiveStatus && !isNotStarted && !isEnded;
  return { isActiveStatus, startDate, endDate, isNotStarted, isEnded, isWindowOpen };
};

const statusMap: Record<BackendCompetitionResponse["status"], Competition["status"]> = {
  DRAFT: "draft",
  ACTIVE: "active",
  COMPLETED: "completed",
};

const backendStatusMap: Record<Competition["status"], BackendCompetitionResponse["status"]> = {
  draft: "DRAFT",
  published: "ACTIVE",
  archived: "COMPLETED",
  active: "ACTIVE",
  completed: "COMPLETED",
};

export const toCompetition = (response: BackendCompetitionResponse): Competition => {
  const tasks = response.tasks ? response.tasks.map(toChallenge) : [];
  const taskIds =
    response.taskIds && response.taskIds.length > 0
      ? response.taskIds
      : tasks.map((t) => t.id);

  return {
    id: response.id,
    title: response.title,
    description: response.description ?? "",
    status: statusMap[response.status],
    startsAt: response.startDate ?? null,
    endsAt: response.endDate ?? null,
    ratingVisible: true,
    promoCodesEnabled: false,
    createdAt: response.createdAt ?? undefined,
    sumTestPoints: response.sumTestPoints,
    leaderboardHidden: response.leaderboardHidden,
    testMode: Boolean(response.testMode),
    accessLocked: Boolean(response.accessLocked),
    requiredTests: response.requiredTests ?? [],
    hiddenStudentIds: response.hiddenStudentIds || [],
    tasks,
    taskIds,
    tasksCount: response.tasksCount ?? taskIds.length,
    visibilityScope: response.visibilityScope ?? "ALL",
    targetFlowIds: response.targetFlowIds ?? [],
    targetFlowNames: response.targetFlowNames ?? [],
    targetGroupIds: response.targetGroupIds ?? [],
    targetGroupNames: response.targetGroupNames ?? [],
  };
};

export const toBackendPayload = (payload: CompetitionPayload) => ({
  title: payload.title,
  description: payload.description,
  startDate: payload.startsAt ?? null,
  endDate: payload.endsAt ?? null,
  status: backendStatusMap[payload.status],
  sumTestPoints: payload.sumTestPoints,
  leaderboardHidden: payload.leaderboardHidden,
  testMode: Boolean(payload.testMode),
  hiddenStudentIds: payload.hiddenStudentIds,
  visibilityScope: payload.visibilityScope ?? "ALL",
  targetFlowIds: payload.visibilityScope === "TARGETED" ? (payload.targetFlowIds ?? []) : [],
  targetGroupIds: payload.visibilityScope === "TARGETED" ? (payload.targetGroupIds ?? []) : [],
  ...(payload.taskIds !== undefined ? { taskIds: payload.taskIds } : {}),
});

const inFlightAdminCompetitions = new Map<string, Promise<Competition[]>>();

/**
 * Public Competitions API — GET endpoints available to all authenticated users.
 */
export const competitionsApi = {
  async getAll(options?: { includeTasks?: boolean }): Promise<Competition[]> {
    const path =
      options?.includeTasks === false
        ? "/api/competitions?includeTasks=false"
        : "/api/competitions";
    const response = await apiRequest<BackendCompetitionResponse[]>(path);
    return response.map(toCompetition);
  },

  async getById(id: string): Promise<Competition> {
    const response = await apiRequest<BackendCompetitionResponse>(`/api/competitions/${id}`);
    return toCompetition(response);
  },
};

/**
 * Admin Competitions API — mutation endpoints.
 * Admin actions are routed to /api/admin/competitions.
 */
export const adminCompetitionsApi = {
  async getAll(options?: { includeTasks?: boolean }): Promise<Competition[]> {
    const path =
      options?.includeTasks === true
        ? "/api/admin/competitions?includeTasks=true"
        : "/api/admin/competitions";
    const existing = inFlightAdminCompetitions.get(path);
    if (existing) {
      return existing;
    }
    const requestPromise = apiRequest<BackendCompetitionResponse[]>(path)
      .then((response) => response.map(toCompetition))
      .finally(() => {
        inFlightAdminCompetitions.delete(path);
      });
    inFlightAdminCompetitions.set(path, requestPromise);
    return requestPromise;
  },

  async create(payload: CompetitionPayload): Promise<Competition> {
    const response = await apiRequest<BackendCompetitionResponse>("/api/admin/competitions", {
      method: "POST",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toCompetition(response);
  },

  async update(id: string, payload: CompetitionPayload): Promise<Competition> {
    const response = await apiRequest<BackendCompetitionResponse>(`/api/admin/competitions/${id}`, {
      method: "PUT",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toCompetition(response);
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/competitions/${id}`, {
      method: "DELETE",
    });
  },

  async clone(id: string): Promise<Competition> {
    const response = await apiRequest<BackendCompetitionResponse>(
      `/api/admin/competitions/${id}/clone`,
      {
        method: "POST",
      },
    );
    return toCompetition(response);
  },

  async linkTasks(competitionId: string, taskIds: string[]): Promise<void> {
    await apiRequest<void>(`/api/admin/competitions/${competitionId}/tasks`, {
      method: "POST",
      body: JSON.stringify({ taskIds }),
    });
  },
};
