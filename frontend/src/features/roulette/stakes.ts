import type { State } from "./api";
import { stakeChoices } from "./StakeBar";

export type StakeOption = ReturnType<typeof stakeChoices>[number];

export function spinCap(option: StakeOption) {
  return Math.max(0, Math.min(option.limit.max, option.current, option.max ?? option.current));
}

export function chipMax(option: StakeOption, pendingTotal: number) {
  const leftBalance = option.current - pendingTotal;
  const leftLimit = option.limit.max - pendingTotal;
  return Math.max(0, Math.min(leftBalance, leftLimit, option.max ?? option.current));
}

export function pendingChipMax(option: StakeOption, betCount: number) {
  const cap = spinCap(option);
  if (betCount <= 0) return cap;
  return Math.floor(cap / betCount / option.step) * option.step;
}

export function stepValid(amount: number, step: number) {
  return Math.abs(amount / step - Math.round(amount / step)) < 1e-7;
}

export function parseStakeAmount(
  raw: string,
  option: StakeOption | undefined,
  pendingTotal: number,
  maxOverride?: number,
) {
  if (!option) return null;
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount <= 0) return null;
  const max = maxOverride ?? chipMax(option, pendingTotal);
  if (amount < option.limit.min || amount > max || !stepValid(amount, option.step)) return null;
  return amount;
}

export function spinAllowed(
  option: StakeOption | undefined,
  pendingTotal: number,
  state: State,
) {
  if (!option || state.pendingSpin) return false;
  if (pendingTotal < option.limit.min) return false;
  if (pendingTotal > Math.min(option.limit.max, option.current)) return false;
  return stepValid(pendingTotal, option.step);
}

export function formatBetType(type: string, pocket?: string | null) {
  if (type === "STRAIGHT" && pocket) return pocket;
  const map: Record<string, string> = {
    RED: "Красное", BLACK: "Чёрное", EVEN: "Чёт", ODD: "Нечёт",
    LOW: "1–18", HIGH: "19–36",
    DOZEN_1: "1-я 12", DOZEN_2: "2-я 12", DOZEN_3: "3-я 12",
    COLUMN_1: "Кол. 1", COLUMN_2: "Кол. 2", COLUMN_3: "Кол. 3",
  };
  return map[type] ?? type;
}