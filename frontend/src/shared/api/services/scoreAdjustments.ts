import { apiRequest } from "@/shared/api/client";
import type { GameHistoryInfo } from "@/shared/types/lottery";

export interface ScoreAdjustmentPayload {
  studentId: string;
  competitionId?: string;
  points: number;
  reason: string;
}

export interface ScoreAdjustmentResponse {
  id: string;
  studentId: string;
  studentName: string;
  username: string;
  competitionId: string | null;
  points: number;
  reason: string;
  createdAt: string;
  groupId?: string | null;
  groupName?: string | null;
  competitionTitle?: string | null;
  createdBy?: string | null;
}

export interface StudentCtfBalanceResponse {
  studentId: string;
  competitionId: string | null;
  actualBalance: number;
  displayedBalance: number;
  adjustmentsSum: number;
  disqualified: boolean;
}

export type ScoreAdjustmentDirection = "POSITIVE" | "NEGATIVE";
export type ScoreAdjustmentSortOrder = "NEWEST" | "OLDEST" | "POINTS_DESC" | "POINTS_ASC";

export interface ScoreAdjustmentHistoryQuery {
  studentId?: string;
  groupId?: string;
  ungrouped?: boolean;
  competitionId?: string;
  withoutCompetition?: boolean;
  direction?: ScoreAdjustmentDirection;
  order?: ScoreAdjustmentSortOrder;
  page?: number;
}

export interface AdminScoreAdjustmentHistoryResponse {
  items: ScoreAdjustmentResponse[];
  historyInfo: GameHistoryInfo;
}

export const scoreAdjustmentsApi = {
  async createAdjustment(payload: ScoreAdjustmentPayload): Promise<void> {
    await apiRequest<void>("/api/admin/score-adjustments", {
      method: "POST",
      body: JSON.stringify({
        studentId: payload.studentId,
        competitionId: payload.competitionId || null,
        points: payload.points,
        reason: payload.reason,
      }),
    });
  },

  async getAll(): Promise<ScoreAdjustmentResponse[]> {
    return await apiRequest<ScoreAdjustmentResponse[]>("/api/score-adjustments");
  },

  async getAdminHistory(
    query: ScoreAdjustmentHistoryQuery = {},
  ): Promise<AdminScoreAdjustmentHistoryResponse> {
    const params = new URLSearchParams();
    if (query.ungrouped) params.set("ungrouped", "true");
    else if (query.groupId) params.set("groupId", query.groupId);
    if (query.studentId) params.set("studentId", query.studentId);
    if (query.withoutCompetition) params.set("withoutCompetition", "true");
    else if (query.competitionId) params.set("competitionId", query.competitionId);
    if (query.direction) params.set("direction", query.direction);
    if (query.order && query.order !== "NEWEST") params.set("order", query.order);
    if (query.page && query.page > 0) params.set("page", String(query.page));
    const qs = params.toString();
    return await apiRequest<AdminScoreAdjustmentHistoryResponse>(
      `/api/admin/score-adjustments${qs ? `?${qs}` : ""}`,
    );
  },

  async getBalance(
    studentId: string,
    competitionId?: string,
  ): Promise<StudentCtfBalanceResponse> {
    const params = new URLSearchParams({ studentId });
    if (competitionId) params.set("competitionId", competitionId);
    return await apiRequest<StudentCtfBalanceResponse>(
      `/api/admin/score-adjustments/balance?${params.toString()}`,
    );
  },
};
