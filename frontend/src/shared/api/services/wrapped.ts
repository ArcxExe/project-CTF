import { apiRequest } from "@/shared/api/client";

export type WrappedVisibilityScope = "ALL" | "SCOPED";

export interface WrappedConfig {
  enabled: boolean;
  periodTitle: string;
  periodFrom: string | null;
  periodTo: string | null;
  visibilityScope: WrappedVisibilityScope;
  targetFlowIds: string[];
  targetGroupIds: string[];
  includeCasino: boolean;
  showDashboardBanner: boolean;
  teacherNote: string | null;
  updatedAt: string | null;
}

export interface WrappedConfigUpdateRequest {
  enabled: boolean;
  periodTitle: string;
  periodFrom: string | null;
  periodTo: string | null;
  visibilityScope: WrappedVisibilityScope;
  targetFlowIds: string[];
  targetGroupIds: string[];
  includeCasino: boolean;
  showDashboardBanner: boolean;
  teacherNote: string | null;
}

export interface WrappedStatus {
  available: boolean;
  showBanner: boolean;
  periodTitle: string;
  telegramLinked: boolean;
}

export interface WrappedTelegramSendResponse {
  queued: boolean;
  retryAfterSeconds: number;
  message: string;
}

export type CasinoGameCode =
  | "ROULETTE"
  | "DROP"
  | "POKER"
  | "CRASH"
  | "BLACKJACK"
  | "SLOTS"
  | "WHEEL";

export interface CasinoFavoriteGame {
  code: CasinoGameCode;
  title: string;
  rounds: number;
}

export interface CasinoHighlight {
  gameCode: string;
  gameTitle: string;
  amount: number;
  unit: string | null;
  at: string | null;
}

export interface CurrencySummary {
  wagered: number;
  won: number;
  lost: number;
  net: number;
  biggestWin: CasinoHighlight | null;
  biggestLoss: CasinoHighlight | null;
}

export interface CasinoGameDetail {
  code: CasinoGameCode;
  title: string;
  roundsCount: number;
  winsCount: number;
  lossesCount: number;
  pushesCount: number;
  winRatePercent: number;
  byCurrency: Record<string, CurrencySummary>;
  highlights: Record<string, unknown>;
  quote: string;
}

export interface WrappedCasino {
  totalRounds: number;
  totalWins: number;
  totalLosses: number;
  overallWinRatePercent: number;
  favoriteGame: CasinoFavoriteGame | null;
  byCurrency: Record<string, CurrencySummary>;
  biggestWinByCurrency: Record<string, CasinoHighlight>;
  biggestLossByCurrency: Record<string, CasinoHighlight>;
  gamesBreakdown: CasinoGameDetail[];
  maxCrashMultiplier: number | null;
  casesOpened: number;
  examGradesWon: number;
  scoreChangesCount: number;
  activityTimestamps: string[];
}

export interface WrappedRhythm {
  hourlyActivity: number[];
  peakHour: number | null;
  peakDayOfWeek: number | null;
  peakDayName: string | null;
  nightActivityPercent: number;
  activeDaysCount: number;
  longestStreakDays: number;
  totalEventsCount: number;
}

export interface WrappedFastestSolve {
  taskTitle: string;
  category: string;
  durationSeconds: number;
}

export interface WrappedStubbornSolve {
  taskTitle: string;
  category: string;
  attemptsCount: number;
}

export interface WrappedCategoryBreakdown {
  category: string;
  solvedCount: number;
}

export interface WrappedCtfStats {
  uniqueSolvedCount: number;
  totalAttempts: number;
  correctAttempts: number;
  wrongAttempts: number;
  accuracyPercent: number;
  sniperSolvesCount: number;
  firstBloodsCount: number;
  fastestSolve: WrappedFastestSolve | null;
  mostStubbornSolve: WrappedStubbornSolve | null;
  topCategory: string | null;
  categories: WrappedCategoryBreakdown[];
}

export interface WrappedStudyStats {
  sScore: number;
  cumulativeGrade: number;
  examScore: number | null;
  finalGrade: number | null;
  labScore: number;
  labMax: number;
  acceptedLabsCount: number;
  labsTotalCount: number;
  ktScore: number;
  ctfScore: number;
  groupRank: number;
  groupTotal: number;
  groupPercentile: number;
  flowRank: number | null;
  flowTotal: number | null;
  quizzesCompleted: number;
  quizAvgPercent: number;
  quizBestPercent: number;
  perfectQuizzesCount: number;
  presentCount: number;
  absentCount: number;
  excusedCount: number;
  attendancePercent: number | null;
}

export interface WrappedSwingHighlight {
  label: string;
  delta: number;
  unit: string;
  reason: string;
  at: string;
}

export interface WrappedTeacherChanges {
  totalChanges: number;
  positiveCount: number;
  negativeCount: number;
  ctfNetDelta: number;
  labNetDelta: number;
  ktChangesCount: number;
  examChangesCount: number;
  biggestBonus: WrappedSwingHighlight | null;
  biggestPenalty: WrappedSwingHighlight | null;
}

export interface WrappedPromoChanges {
  redeemedCount: number;
  bonusSummaries: string[];
  ctfBonusTotal: number;
  labBonusTotal: number;
  ktBonusTotal: number;
}

export interface WrappedScoreSwings {
  teacherChanges: WrappedTeacherChanges;
  promoChanges: WrappedPromoChanges;
  casinoChangesCount: number;
  totalScoreSwingEvents: number;
}

export interface WrappedSocialStats {
  messagesToTeacher: number;
  aiQuestionsCount: number;
  promoCodesRedeemed: number;
}

export interface WrappedArchetype {
  code: string;
  title: string;
  description: string;
  emoji: string;
}

export interface WrappedBadge {
  code: string;
  label: string;
  emoji: string;
}

export interface WrappedQuotes {
  intro: string;
  rhythm: string;
  ctf: string;
  study: string;
  swings: string;
  casino: string;
  social: string;
  archetype: string;
  summary: string;
}

export interface WrappedReport {
  studentId: string;
  fullName: string;
  groupName: string | null;
  periodTitle: string;
  periodFrom: string | null;
  periodTo: string | null;
  teacherNote: string | null;
  generatedAt: string;
  rhythm: WrappedRhythm;
  ctf: WrappedCtfStats;
  study: WrappedStudyStats;
  scoreSwings: WrappedScoreSwings;
  casino: WrappedCasino | null;
  social: WrappedSocialStats;
  archetype: WrappedArchetype;
  badges: WrappedBadge[];
  quotes: WrappedQuotes;
}

export interface WrappedHallOfFameSummary {
  totalCtfSolves: number;
  totalFirstBloods: number;
  totalAcceptedLabs: number;
  avgSScore: number;
  avgAccuracyPercent: number;
  totalCasinoRounds: number;
  totalScoreSwingEvents: number;
}

export interface WrappedHallOfFameEntry {
  studentId: string;
  fullName: string;
  groupName: string | null;
  value: number;
  formattedValue: string;
  detail: string | null;
}

export interface WrappedHallOfFameNomination {
  code: string;
  title: string;
  emoji: string;
  leaders: WrappedHallOfFameEntry[];
}

export interface WrappedHallOfFame {
  periodTitle: string;
  periodFrom: string | null;
  periodTo: string | null;
  includeCasino: boolean;
  flowId: string | null;
  groupId: string | null;
  studentsCount: number;
  summary: WrappedHallOfFameSummary;
  nominations: WrappedHallOfFameNomination[];
  generatedAt: string;
}

export interface WrappedHallOfFameParams {
  flowId?: string;
  groupId?: string;
}

export const wrappedApi = {
  async getStatus(): Promise<WrappedStatus> {
    return apiRequest<WrappedStatus>("/api/wrapped/status");
  },

  async getMyWrapped(): Promise<WrappedReport> {
    return apiRequest<WrappedReport>("/api/wrapped/me");
  },

  async sendTelegram(): Promise<WrappedTelegramSendResponse> {
    return apiRequest<WrappedTelegramSendResponse>("/api/wrapped/me/send-telegram", {
      method: "POST",
    });
  },

  async getConfig(): Promise<WrappedConfig> {
    return apiRequest<WrappedConfig>("/api/admin/wrapped/config");
  },

  async updateConfig(payload: WrappedConfigUpdateRequest): Promise<WrappedConfig> {
    return apiRequest<WrappedConfig>("/api/admin/wrapped/config", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async getHallOfFame(params?: WrappedHallOfFameParams): Promise<WrappedHallOfFame> {
    const query = new URLSearchParams();
    if (params?.flowId) {
      query.set("flowId", params.flowId);
    }
    if (params?.groupId) {
      query.set("groupId", params.groupId);
    }
    const qs = query.toString();
    return apiRequest<WrappedHallOfFame>(
      qs ? `/api/admin/wrapped/hall-of-fame?${qs}` : "/api/admin/wrapped/hall-of-fame",
    );
  },

  async getStudentWrapped(studentId: string): Promise<WrappedReport> {
    return apiRequest<WrappedReport>(`/api/admin/wrapped/students/${encodeURIComponent(studentId)}`);
  },
};
