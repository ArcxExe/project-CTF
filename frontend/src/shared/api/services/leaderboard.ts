import { apiRequest } from "@/shared/api/client";

export interface LeaderboardRow {
  studentId?: string | null;
  place: number;
  participant: string;
  fullName?: string | null;
  group: string;
  score: number;
  solved: number;
  lPercent: number;
  kPercent: number;
  cPercent: number;
  sScore: number;
  isEligible: boolean;
  recommendedGrade: number | null;
  v1?: number;
  v2?: number;
  sCoefficient?: number;
}

interface BackendLeaderboardEntry {
  studentId: string | null;
  username: string;
  fullName?: string | null;
  groupName?: string;
  ctfScore: number;
  solvedCount: number;
  lPercent: number;
  kPercent: number;
  cPercent: number;
  sScore: number;
  recommendedGrade: number | null;
  isEligible: boolean;
  // deprecated fallback fields if any
  score?: number;
  v1?: number;
  v2?: number;
  sCoefficient?: number;
}

export const leaderboardApi = {
  async getAll(scopeType?: string, scopeId?: string, competitionId?: string): Promise<LeaderboardRow[]> {
    const params = new URLSearchParams();
    if (scopeType && scopeId) {
      params.set("scopeType", scopeType);
      params.set("scopeId", scopeId);
    }
    if (competitionId) {
      params.set("competitionId", competitionId);
    }
    const query = params.toString();
    const url = query ? `/api/leaderboard?${query}` : "/api/leaderboard";
    const response = await apiRequest<BackendLeaderboardEntry[]>(url);

    return response.map((entry, index) => ({
      studentId: entry.studentId ?? null,
      place: index + 1,
      participant: entry.username,
      fullName: entry.fullName ?? null,
      group: entry.groupName ?? "Без группы",
      score: entry.ctfScore ?? entry.score ?? 0,
      solved: entry.solvedCount ?? 0,
      lPercent: entry.lPercent ?? 0,
      kPercent: entry.kPercent ?? 0,
      cPercent: entry.cPercent ?? 0,
      sScore: entry.sScore ?? 0,
      isEligible: entry.isEligible ?? false,
      recommendedGrade: entry.recommendedGrade,
      v1: entry.lPercent ?? entry.v1 ?? 0,
      v2: entry.cPercent ?? entry.v2 ?? 0,
      sCoefficient: entry.sScore ?? entry.sCoefficient ?? 0,
    }));
  },
};
