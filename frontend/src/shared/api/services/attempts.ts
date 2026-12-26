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
  testCompetition?: boolean;
}

export const attemptsApi = {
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
        testCompetition: Boolean(item.testCompetition),
      };
    });
  },
};
