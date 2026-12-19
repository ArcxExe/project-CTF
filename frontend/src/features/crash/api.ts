import { apiRequest } from "@/shared/api/client";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import type { Source, Limits, State as Blackjack } from "@/features/blackjack/api";

export type Rules = {
  minCashout: number; dailyLimit: number;
  enabled: boolean; launchRisk: number; survival: number; cap: number; seconds: number; limits: Limits;
};
export type Settings = { version: number; rules: Rules };
type Bet = { source: Source; slot: number | null; stake: number; autoAt: number | null };
export type Flight = Bet & { id: string; createdAt: string; seconds: number; cap: number };
export const outcomes = { MANUAL: "Забрано", AUTO: "Автовывод", CAP: "Выплата на пределе (архив)", CRASH: "Авария" };
export type Result = {
  crashAt?: number; ctfCarry: number;
  flight: Flight; studentId: string; outcome: keyof typeof outcomes; multiplier: number;
  delta: number; remaining: number; transfers: { source: Source; slot?: number; delta: number }[];
};
export type Admin = { settings: Settings; history: Result[]; historyInfo: GameHistoryInfo };
export type State = Pick<Blackjack, "balances" | "overflow"> & {
  quota?: {used:number; availableAt:string|null} | null;
  settings: Settings; history: Result[]; blocked: string | null; current: Flight | null; serverTime: number;
};

const url = "/api/lottery/crash";
const admin = "/api/admin/lottery/crash";
// If a reply stalls, recover via state. Never resend a wager or a withdrawal automatically.
const post = (path: string, body: unknown) => apiRequest<State>(url + path, {
  method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout?.(path === "/cashout" ? 3000 : 8000),
});
export const crash = {
  state: () => apiRequest<State>(url, {signal: AbortSignal.timeout?.(5000)}),
  pulse: (id: string) => apiRequest<{ serverTime: number; ended: boolean }>(url + "/pulse/" + id,
    {signal: AbortSignal.timeout?.(2000)}),
  launch: (body: Bet & { previousRoundId: string | null; revision: number }) => post("/launch", body),
  cashout: (id: string) => post("/cashout", { id }),
  transfer: ({id, version}: NonNullable<State["overflow"]>, {source, slot}: Pick<Bet,"source"|"slot">) =>
    post("/transfer", { id, version, source, slot }),
  admin: (query = "") => apiRequest<Admin>(admin + query),
  configure: (settings: Settings) => apiRequest<Settings>(admin, { method: "PUT", body: JSON.stringify(settings) }),
};

export const multiple = (n: number) => n.toFixed(2).replace(".", ",") + "×";
export const beyondCap = (cap: number) => (Math.round(cap * 100) + 1) / 100;
export const message = (e: unknown) => e instanceof Error && e.name === "TimeoutError" ? "Сервер не ответил вовремя."
  : e instanceof Error ? e.message : "Не удалось получить данные";
export const chance = (rules: Rules, x: number) =>
  (100 - rules.launchRisk) * Math.pow(rules.survival / 100, Math.log2(x));
