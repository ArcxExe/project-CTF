import { apiRequest } from "@/shared/api/client";

export interface AttemptHistoryEntry {
  attemptId: string;
  challengeId: string;
  taskId?: string;
  challengeTitle: string;
  correct: boolean;
  isCorrect?: boolean;
  earnedPoints: number;
  submittedAt: string;
  competitionId?: string | null;
  competitionTitle?: string | null;
  testCompetition?: boolean;
}

export interface FlagRateLimitStatus {
  remainingAttemptsMinute: number;
  maxAttemptsMinute: number;
  remainingAttemptsHour: number;
  maxAttemptsHour: number;
  retryAfterSeconds: number;
}

export const normalizeFlagRateLimitStatus = (
  raw: unknown,
): FlagRateLimitStatus | null => {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const maxMin = Number(obj.maxAttemptsMinute);
  const remMin = Number(obj.remainingAttemptsMinute);
  const maxHour = Number(obj.maxAttemptsHour);
  const remHour = Number(obj.remainingAttemptsHour);
  const retry = Number(obj.retryAfterSeconds ?? 0);
  if (!Number.isFinite(maxMin) || !Number.isFinite(remMin) || !Number.isFinite(maxHour) || !Number.isFinite(remHour)) {
    return null;
  }
  return {
    remainingAttemptsMinute: Math.max(0, Math.floor(remMin)),
    maxAttemptsMinute: Math.max(1, Math.floor(maxMin)),
    remainingAttemptsHour: Math.max(0, Math.floor(remHour)),
    maxAttemptsHour: Math.max(1, Math.floor(maxHour)),
    retryAfterSeconds: Number.isFinite(retry) ? Math.max(0, Math.ceil(retry)) : 0,
  };
};

export const attemptsApi = {
  async getSubmitStatus(taskId: string): Promise<FlagRateLimitStatus> {
    const response = await apiRequest<unknown>(
      `/api/challenges/${encodeURIComponent(taskId)}/submit-status`,
    );
    return (
      normalizeFlagRateLimitStatus(response) ?? {
        remainingAttemptsMinute: 5,
        maxAttemptsMinute: 5,
        remainingAttemptsHour: 25,
        maxAttemptsHour: 25,
        retryAfterSeconds: 0,
      }
    );
  },

  async getHistory(challengeId?: string): Promise<AttemptHistoryEntry[]> {
    const query = challengeId
      ? `?taskId=${encodeURIComponent(challengeId)}&challengeId=${encodeURIComponent(challengeId)}`
      : "";
    const response = await apiRequest<any[]>(`/api/attempts/history${query}`);
    return (Array.isArray(response) ? response : []).map((item) => {
      const cId = String(item.challengeId ?? item.taskId ?? "");
      const isCorr = Boolean(item.correct ?? item.isCorrect);
      return {
        attemptId: String(item.attemptId ?? item.id ?? ""),
        challengeId: cId,
        taskId: cId,
        challengeTitle: String(item.challengeTitle ?? item.taskTitle ?? item.title ?? ""),
        correct: isCorr,
        isCorrect: isCorr,
        earnedPoints: Number(item.earnedPoints ?? item.scoreAwarded ?? 0),
        submittedAt: String(item.submittedAt ?? ""),
        competitionId: item.competitionId ? String(item.competitionId) : null,
        competitionTitle:
          typeof item.competitionTitle === "string" && item.competitionTitle.trim()
            ? item.competitionTitle.trim()
            : null,
        testCompetition: Boolean(item.testCompetition),
      };
    });
  },
};
