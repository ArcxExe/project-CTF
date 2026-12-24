import { apiRequest } from "@/shared/api/client";
import type { State as BlackjackState } from "@/features/blackjack/api";
import type { GameHistoryInfo, LotteryStakeSource, StudentLotteryBalances } from "@/shared/types/lottery";

export type Source = LotteryStakeSource;
export type Overflow = NonNullable<BlackjackState["overflow"]>;
export type TransferTarget = { source: Source; slot: number | null };
export type Limit = { enabled: boolean; min: number; max: number };
export type Limits = Record<Source, Limit>;
export type BetType =
  | "STRAIGHT"
  | "DOZEN_1" | "DOZEN_2" | "DOZEN_3"
  | "COLUMN_1" | "COLUMN_2" | "COLUMN_3"
  | "RED" | "BLACK" | "EVEN" | "ODD" | "LOW" | "HIGH";

export interface BetRequest { type: BetType; pocket?: string | null; stake: number }
export interface BetResult { type: BetType; pocket: string | null; stake: number; won: boolean; delta: number }
export interface SpinView {
  id: string;
  source: Source;
  slot: number | null;
  totalStake: number;
  pocket: string;
  bets: BetResult[];
  totalDelta: number;
  remaining: number;
  transfers: (TransferTarget & { delta: number })[];
  createdAt: string;
}
export interface State {
  enabled: boolean;
  limits: Limits;
  balances: StudentLotteryBalances;
  pendingSpin: boolean;
  houseEdge: number;
  history: SpinView[];
  overflow: Overflow | null;
}
export interface Settings { enabled: boolean; houseEdge: number; limits: Limits }
export interface Entry {
  studentId?: string;
  student?: string;
  houseEdge: number;
  rigged: boolean;
  spin: SpinView;
}
export interface AdminState {
  historyInfo?: GameHistoryInfo;
  settings: Settings;
  history: Entry[];
}

const url = "/api/lottery/roulette";
const adminUrl = "/api/admin/lottery/roulette";

export const rouletteApi = {
  access: (signal?: AbortSignal) => apiRequest<{ enabled: boolean; pending: boolean }>(url + "/access", { signal }),
  state: () => apiRequest<State>(url),
  clearHistory: () => apiRequest<State>(url + "/history", { method: "DELETE" }),
  spin: (body: {
    source: Source;
    slot: number | null;
    bets: BetRequest[];
    expectedHouseEdge: number;
  }) => apiRequest<State>(url + "/spin", { method: "POST", body: JSON.stringify(body) }),
  transfer: ({ id, version }: Overflow, { source, slot }: TransferTarget) =>
    apiRequest<State>(url + "/transfer", { method: "POST", body: JSON.stringify({ id, version, source, slot }) }),
  admin: (query = "") => apiRequest<AdminState>(adminUrl + query),
  clearAdminHistory: () => apiRequest<AdminState>(adminUrl + "/history", { method: "DELETE" }),
  configure: (settings: Settings) =>
    apiRequest<AdminState>(adminUrl, { method: "PUT", body: JSON.stringify(settings) }),
};
