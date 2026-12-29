import { apiRequest, downloadApiFile } from "@/shared/api/client";
import {
  normalizeFlagRateLimitStatus,
  type FlagRateLimitStatus,
} from "@/shared/api/services/attempts";

export interface TaskAttachedMaterial {
  id: string;
  title: string;
  category: string;
  originalFilename: string;
  fileSize: number;
}

export interface TaskMaterialContentResponse {
  id: string;
  title: string;
  category: string;
  originalFilename: string;
  fileSize: number;
  content: string;
}

/**
 * Frontend CTF Task model (formerly Challenge).
 */
export interface CtfTask {
  id: string;
  title: string;
  description: string;
  category?: string;
  difficulty?: "easy" | "medium" | "hard" | string;
  baseScore: number;
  maxScore?: number;
  isFirstBloodOnly?: boolean;
  solvedCount?: number;
  firstBloodTaken?: boolean;
  points: number;
  createdAt: string;
  taskType?: "FLAG" | string;
  attachments?: string[];
  attachedMaterials?: TaskAttachedMaterial[];
  taskCode?: string;
  bankId?: string;
  pool?: string;
  wave?: number;
}

export type Challenge = CtfTask;

/**
 * Payload for creating/updating a task.
 */
export interface ChallengePayload {
  title: string;
  description?: string;
  category?: string;
  difficulty?: string;
  baseScore: number;
  maxScore?: number;
  isFirstBloodOnly?: boolean;
  flag?: string;
  taskType?: "FLAG" | string;
  attachments?: string[];
  materialIds?: string[];
  taskCode?: string;
  bankId?: string;
  pool?: string;
  wave?: number;
  solutionInternal?: string;
}

/** Matches backend CtfTaskResponse (challenges/dto/CtfTaskResponse.java) */
export interface BackendChallengeResponse {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  difficulty: string | null;
  baseScore: number;
  maxScore?: number;
  isFirstBloodOnly?: boolean;
  solvedCount?: number;
  firstBloodTaken?: boolean;
  createdAt: string;
  taskType?: "FLAG" | string;
  attachments?: string[];
  attachedMaterials?: TaskAttachedMaterial[];
  taskCode?: string | null;
  bankId?: string | null;
  pool?: string | null;
  wave?: number | null;
}

export interface TaskImportResultDto {
  dryRun: boolean;
  createdCount: number;
  updatedCount: number;
  mainPoolCount: number;
  reservePoolCount: number;
  totalPoints: number;
  skippedRows: number;
  linkedToCompetitionCount: number;
  errors: string[];
  warnings: string[];
}

export interface BulkActionResponse {
  updatedCount: number;
  skippedCount: number;
  errors: string[];
}

export type TaskBulkAction = "PUBLISH" | "UNPUBLISH" | "DELETE" | "UPDATE_META";

export interface TaskBulkActionPayload {
  ids: string[];
  action: TaskBulkAction;
  pool?: string;
  bank?: string;
  wave?: number;
  category?: string;
}

export interface SubmitFlagResponse {
  challengeId: string;
  correct: boolean;
  isCorrect?: boolean;
  message: string;
  pointsAdded: number;
  rateLimit?: FlagRateLimitStatus | null;
}

export const toChallenge = (response: BackendChallengeResponse): Challenge => {
  const solvedCount = Number(response.solvedCount ?? 0);
  return {
    id: response.id,
    title: response.title,
    description: response.description ?? "",
    category: response.category ?? undefined,
    difficulty: response.difficulty ?? undefined,
    baseScore: response.baseScore,
    maxScore: response.maxScore ?? response.baseScore,
    isFirstBloodOnly: Boolean(response.isFirstBloodOnly),
    solvedCount,
    firstBloodTaken: Boolean(response.firstBloodTaken || solvedCount > 0),
    points: response.baseScore,
    createdAt: response.createdAt,
    taskType: response.taskType ?? "FLAG",
    attachments: response.attachments ?? [],
    attachedMaterials: response.attachedMaterials ?? [],
    taskCode: response.taskCode ?? undefined,
    bankId: response.bankId ?? "GLOBAL",
    pool: response.pool ?? "MAIN",
    wave: response.wave ?? undefined,
  };
};

const toBackendPayload = (payload: ChallengePayload) => ({
  title: payload.title,
  description: payload.description,
  category: payload.category,
  difficulty: payload.difficulty,
  baseScore: payload.baseScore,
  maxScore: payload.maxScore ?? payload.baseScore,
  isFirstBloodOnly: Boolean(payload.isFirstBloodOnly),
  flag: payload.flag,
  taskType: payload.taskType ?? "FLAG",
  attachments: payload.attachments,
  materialIds: payload.materialIds,
  taskCode: payload.taskCode,
  bankId: payload.bankId,
  pool: payload.pool,
  wave: payload.wave,
  solutionInternal: payload.solutionInternal,
});

export const normalizeSubmitFlagResponse = (
  raw: Record<string, unknown> | null | undefined,
  fallbackChallengeId: string,
): SubmitFlagResponse => {
  const res = raw ?? {};
  const correct = Boolean(res.correct ?? res.isCorrect);
  const pointsAdded = Number(res.pointsAdded ?? 0);
  return {
    challengeId: String(res.challengeId ?? fallbackChallengeId),
    correct,
    isCorrect: correct,
    message: String(res.message ?? ""),
    pointsAdded: Number.isFinite(pointsAdded) ? pointsAdded : 0,
    rateLimit: normalizeFlagRateLimitStatus(res.rateLimit),
  };
};

/**
 * Public Challenges API — GET endpoints available to all authenticated users.
 */
export const challengesApi = {
  async getAll(): Promise<Challenge[]> {
    const response = await apiRequest<BackendChallengeResponse[]>("/api/challenges");
    return response.map(toChallenge);
  },

  async getById(id: string, competitionId?: string): Promise<Challenge> {
    const trimmedCompId = competitionId?.trim();
    const url = trimmedCompId
      ? `/api/challenges/${id}?competitionId=${encodeURIComponent(trimmedCompId)}`
      : `/api/challenges/${id}`;
    const response = await apiRequest<BackendChallengeResponse>(url);
    return toChallenge(response);
  },

  async getMaterialContent(
    taskId: string,
    materialId: string,
    competitionId?: string,
  ): Promise<TaskMaterialContentResponse> {
    const trimmedCompId = competitionId?.trim();
    const qs = trimmedCompId ? `?competitionId=${encodeURIComponent(trimmedCompId)}` : "";
    return await apiRequest<TaskMaterialContentResponse>(
      `/api/challenges/${taskId}/materials/${materialId}/content${qs}`,
    );
  },

  async submitFlag(id: string, flag: string, competitionId?: string): Promise<SubmitFlagResponse> {
    const trimmedCompId = competitionId?.trim();
    const body = trimmedCompId ? { flag, competitionId: trimmedCompId } : { flag };
    const res = await apiRequest<Record<string, unknown>>(`/api/challenges/${id}/submit`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return normalizeSubmitFlagResponse(res, id);
  },
};

/**
 * Admin Challenges API — mutation endpoints protected on backend.
 */
export const adminChallengesApi = {
  async getAll(): Promise<Challenge[]> {
    const response = await apiRequest<BackendChallengeResponse[]>("/api/challenges");
    return response.map(toChallenge);
  },

  async create(payload: ChallengePayload & { flag: string }): Promise<Challenge> {
    const response = await apiRequest<BackendChallengeResponse>("/api/challenges", {
      method: "POST",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toChallenge(response);
  },

  async update(id: string, payload: ChallengePayload): Promise<Challenge> {
    const response = await apiRequest<BackendChallengeResponse>(`/api/challenges/${id}`, {
      method: "PUT",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toChallenge(response);
  },

  async getFlag(id: string): Promise<{ flag: string; flagHashed?: boolean; solutionInternal?: string }> {
    return await apiRequest<{ flag: string; flagHashed?: boolean; solutionInternal?: string }>(
      `/api/challenges/${id}/flag`,
    );
  },

  async importTasks(
    file: File,
    options?: { dryRun?: boolean; competitionId?: string },
  ): Promise<TaskImportResultDto> {
    const formData = new FormData();
    formData.append("file", file);
    const params = new URLSearchParams();
    if (options?.dryRun) {
      params.set("dryRun", "true");
    }
    if (options?.competitionId) {
      params.set("competitionId", options.competitionId);
    }
    const qs = params.toString();
    return await apiRequest<TaskImportResultDto>(`/api/challenges/import${qs ? `?${qs}` : ""}`, {
      method: "POST",
      body: formData,
    });
  },

  async downloadTemplate(): Promise<void> {
    await downloadApiFile("/api/challenges/import-template", "ctf_tasks_template.xlsx", "Ошибка выгрузки шаблона");
  },

  async exportTasks(): Promise<void> {
    await downloadApiFile("/api/challenges/export", "ctf_tasks_bank.xlsx", "Ошибка экспорта заданий");
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(`/api/challenges/${id}`, {
      method: "DELETE",
    });
  },

  async bulkAction(payload: TaskBulkActionPayload): Promise<BulkActionResponse> {
    return await apiRequest<BulkActionResponse>("/api/admin/tasks/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async clone(id: string): Promise<Challenge> {
    const response = await apiRequest<BackendChallengeResponse>(`/api/challenges/${id}/clone`, {
      method: "POST",
    });
    return toChallenge(response);
  },
};
