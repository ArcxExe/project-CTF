import { apiRequest } from "@/shared/api/client";
import type { LotteryStakeSource, StudentLotteryBalances } from "@/shared/types/lottery";

export type Source = LotteryStakeSource;
export type Limit = { enabled: boolean; min: number; max: number };
export type Limits = Record<Source, Limit>;
export type Action = "HIT" | "STAND" | "DOUBLE" | "SPLIT";
export type Outcome = "WIN" | "LOSS" | "PUSH" | "BLACKJACK";
export interface Round {
  id: string;
  version: number;
  source: Source;
  slot: number | null;
  stake: number;
  dealer: number[];
  dealerTotal: number;
  hands: { cards: number[]; total: number; stake: number; outcome: Outcome | null }[];
  turn: number;
  actions: Action[];
  createdAt: string;
  deadline: string;
  delta: number | null;
}
export interface State {
  enabled: boolean;
  limits: Limits;
  balances: StudentLotteryBalances;
  pendingSpin: boolean;
  dealerAlwaysWins: boolean;
  current: Round | null;
  lastRoundId: string | null;
  history: Round[];
}
export interface Settings {
  enabled: boolean;
  dealerEdge: number;
  limits: Limits;
}
export interface Entry {
  student?: string;
  dealerEdge?: number;
  predetermined?: boolean | null;
  round: Round;
}
export interface AdminState {
  settings: Settings;
  history: Entry[];
}
interface Deal {
  source: Source;
  slot: number | null;
  stake: number;
  previousRoundId: string | null;
  expectedDealerAlwaysWins: boolean;
}

const url = "/api/lottery/blackjack";
const adminUrl = "/api/admin/lottery/blackjack";
export const blackjackApi = {
  state: () => apiRequest<State>(url),
  clearHistory: () => apiRequest<State>(url + "/history", { method: "DELETE" }),
  deal: (deal: Deal) => apiRequest<State>(url + "/deal", { method: "POST", body: JSON.stringify(deal) }),
  move: ({ id, version }: Round, action: Action) =>
    apiRequest<State>(url + "/move", { method: "POST", body: JSON.stringify({ id, version, action }) }),
  admin: () => apiRequest<AdminState>(adminUrl),
  clearAdminHistory: () => apiRequest<AdminState>(adminUrl + "/history", { method: "DELETE" }),
  configure: (settings: Settings) =>
    apiRequest<AdminState>(adminUrl, { method: "PUT", body: JSON.stringify(settings) }),
};
