export type LotteryRewardType =
  | "ADD_CTF"
  | "SUB_CTF"
  | "ADD_LAB"
  | "SUB_LAB"
  | "ADD_KT"
  | "SUB_KT"
  | "EXAM_GRADE";

export type LotteryStakeSource = "CTF" | "LAB" | "KT";

export type LotterySpinStatus = "PENDING_TARGET" | "APPLIED";

export interface LotteryConfig {
  enabled: boolean;
  title: string;
  description: string | null;
  acceptCtf: boolean;
  minBetCtf: number;
  acceptLab: boolean;
  minBetLab: number;
  acceptKt: boolean;
  minBetKt: number;
  updatedAt?: string | null;
}

export interface LotteryReward {
  id: string;
  label: string;
  rewardType: LotteryRewardType;
  rewardValue: number;
  weight: number;
  probabilityPercent: number;
  color: string;
  sortOrder: number;
  active: boolean;
}

export interface LotteryRewardInput {
  id?: string | null;
  label: string;
  rewardType: LotteryRewardType;
  rewardValue: number;
  weight: number;
  color: string;
  sortOrder?: number;
}

export interface LotteryAllocation {
  source?: LotteryStakeSource | null;
  slot: number | null;
  delta: number;
  previousValue: number;
  newValue: number;
}

export function formatAllocationTarget(
  allocation: LotteryAllocation,
  fallbackRewardType: LotteryRewardType,
): string {
  const src: LotteryStakeSource =
    allocation.source ??
    (fallbackRewardType.includes("LAB")
      ? "LAB"
      : fallbackRewardType.includes("KT")
        ? "KT"
        : "CTF");
  if (src === "CTF") {
    return "CTF";
  }
  return src === "LAB"
    ? `ЛР ${allocation.slot ?? ""}`.trim()
    : `КТ ${allocation.slot ?? ""}`.trim();
}

export interface LotterySpin {
  id: string;
  studentId: string;
  studentName: string;
  groupName: string;
  stakeSource: LotteryStakeSource;
  stakeSlot: number | null;
  stakeAmount: number;
  stakeMultiplier: number;
  rewardId: string | null;
  rewardLabel: string;
  rewardType: LotteryRewardType;
  rewardValue: number;
  rewardColor: string;
  status: LotterySpinStatus;
  targetSlot: number | null;
  appliedDelta: number | null;
  previousValue: number | null;
  newValue: number | null;
  remainingValue: number;
  allocations: LotteryAllocation[];
  targetDeadlineAt: string | null;
  autoApplied: boolean;
  createdAt: string;
  appliedAt: string | null;
}

export interface GameHistoryInfo {
  total: number;
  pageSize: number;
  players: { id: string; name: string; groupId: string | null; groupName: string | null }[];
}

export interface AdminLotteryState {
  historyInfo?: GameHistoryInfo;
  config: LotteryConfig;
  rewards: LotteryReward[];
  spins: LotterySpin[];
}

export interface AdminLotteryUpdateRequest {
  enabled: boolean;
  title: string;
  description: string | null;
  acceptCtf: boolean;
  minBetCtf: number;
  acceptLab: boolean;
  minBetLab: number;
  acceptKt: boolean;
  minBetKt: number;
  rewards: LotteryRewardInput[];
}

export interface LabBalance {
  slot: number;
  label: string;
  current: number;
  max: number;
  accepted: boolean;
}

export interface KtBalance {
  slot: number;
  label: string;
  current: number;
  max: number;
  selectableForAdd: boolean;
}

export interface StudentLotteryBalances {
  ctf: number;
  labs: LabBalance[];
  kts: KtBalance[];
  examScore: number | null;
}

export interface StudentLotteryState {
  config: LotteryConfig;
  rewards: LotteryReward[];
  balances: StudentLotteryBalances;
  pendingSpin: LotterySpin | null;
  history: LotterySpin[];
  serverNow: string;
  blackjackActive?: boolean;
}

export interface LotterySpinRequest {
  stakeSource: LotteryStakeSource;
  stakeSlot?: number | null;
  stakeAmount: number;
}

export interface LotterySpinResult {
  spin: LotterySpin;
  rewardIndex: number;
  state: StudentLotteryState;
}

export type LotteryRatingGameFilter = "ALL" | "WHEEL" | "BLACKJACK" | "CRASH" | "SLOTS";

export interface LotteryRatingRow {
  studentId: string;
  studentName: string;
  groupName: string;
  gamesCount: number;
  wheelSpinsCount: number;
  blackjackRoundsCount: number;
  crashRoundsCount: number;
  slotRoundsCount: number;
  wonLab: number;
  wonCtf: number;
  wonKt: number;
  lostLab: number;
  lostCtf: number;
  lostKt: number;
  examGradesWon: number;
  examGradeCounts: Record<string, number>;
}

export interface LotteryRatingResponse {
  game: LotteryRatingGameFilter;
  currentStudentId: string | null;
  rows: LotteryRatingRow[];
}

export const REWARD_TYPE_LABELS: Record<LotteryRewardType, string> = {
  ADD_CTF: "+ Баллы CTF",
  SUB_CTF: "− Баллы CTF",
  ADD_LAB: "+ Баллы к ЛР",
  SUB_LAB: "− Баллы к ЛР",
  ADD_KT: "+ Баллы к КТ (тесту)",
  SUB_KT: "− Баллы к КТ (тесту)",
  EXAM_GRADE: "Оценка за экзамен",
};

export const STAKE_SOURCE_LABELS: Record<LotteryStakeSource, string> = {
  CTF: "CTF",
  LAB: "Лабораторная",
  KT: "Тест (КТ)",
};

export function scaleRewardValue(
  type: LotteryRewardType,
  baseValue: number,
  multiplier: number,
): number {
  const safeMult = Number.isFinite(multiplier) && multiplier > 1 ? multiplier : 1;
  if (type === "EXAM_GRADE") {
    return baseValue;
  }
  if (type === "ADD_CTF" || type === "SUB_CTF") {
    return Math.max(1, Math.round(baseValue * safeMult));
  }
  return Number((baseValue * safeMult).toFixed(2));
}

export function suggestRewardLabel(type: LotteryRewardType, value: number): string {
  const formatted = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  switch (type) {
    case "ADD_CTF":
      return `+${formatted} баллов CTF`;
    case "SUB_CTF":
      return `−${formatted} баллов CTF`;
    case "ADD_LAB":
      return `+${formatted} к ЛР`;
    case "SUB_LAB":
      return `−${formatted} к ЛР`;
    case "ADD_KT":
      return `+${formatted} к КТ`;
    case "SUB_KT":
      return `−${formatted} к КТ`;
    case "EXAM_GRADE":
      return `Экзамен: ${formatted}`;
  }
}
