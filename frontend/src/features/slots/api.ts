import { apiRequest } from "@/shared/api/client";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import type { Source, Limits, State as Blackjack } from "@/features/blackjack/api";

export const names = {
  CHERRY: "Вишня", LEMON: "Лимон", PLUM: "Слива", ORANGE: "Апельсин",
  GRAPES: "Виноград", MELON: "Арбуз", STAR: "Звезда", SEVEN: "Семёрка",
};
export type Icon = keyof typeof names;
export const icons = Object.keys(names) as Icon[];
export const specials = {
  FRUITS: {title:"Фруктовый микс", rule:"Все 15 клеток заняты фруктами, можно разными", icon:"ORANGE"},
  BASKET: {title:"Корзина", rule:"От 8 одинаковых фруктов в любых клетках", icon:"CHERRY"},
  STARS: {title:"Звездопад", rule:"От 5 звёзд в любых клетках", icon:"STAR"},
  ORCHARD: {title:"Фруктовый сад", rule:"Все 15 фруктов одинаковые", icon:"GRAPES"},
  SEVENS: {title:"Джекпот", rule:"Все 15 клеток заняты семёрками", icon:"SEVEN"},
} as const;
type Bonus = keyof typeof specials;
export const bonusKeys = Object.keys(specials) as Bonus[];
type Bonuses = Record<Bonus, number>;
export type Payouts = Record<Icon, number[]>;
export type Levels = { superWin: number; megaWin: number; speedPercent: number };
export type Paytable = { payouts: Payouts; bonuses: Bonuses; factors: Payouts; levels: Levels; lines: string[] };
export type Rules = {
  table: Paytable;
  bonusRates: Bonuses;
  enabled: boolean; winChance: number; symbols: Record<Icon, number>; lengths: number[]; limits: Limits;
};
type Settings = { version: number; rules: Rules };
type Bet = { source: Source; slot: number | null; stake: number };
export type Result = Bet & {
  id: string; studentId: string; createdAt: string; delta: number; remaining: number; ctfCarry: number;
  draw: { cells: Icon[]; line: number | null; matched: number; multiplier: number;
    bonus?: Bonus | null; highlights?: number[] | null };
  transfers: { source: Source; slot: number | null; delta: number }[];
};
export type Admin = { settings: Settings; defaults: Rules; history: Result[]; historyInfo: GameHistoryInfo };
export type State = Pick<Blackjack, "balances" | "overflow" | "limits" | "enabled"> & {
  lastRoundId: string | null; ctfCarry: number;
  revision: number; history: Result[]; blocked: string | null; payouts: Payouts; bonuses: Bonuses; levels: Levels; lines: string[];
};

const url = "/api/lottery/slots";
const admin = "/api/admin/lottery/slots";
const post = (path: string, body: unknown) => apiRequest<State>(url + path, {
  method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout?.(10000),
});
export const slots = {
  state: () => apiRequest<State>(url, {signal: AbortSignal.timeout?.(8000)}),
  spin: (body: Bet & { previousRoundId: string | null; revision: number }) => post("/spin", body),
  transfer: ({id, version}: NonNullable<State["overflow"]>, {source, slot}: Pick<Bet,"source"|"slot">) =>
    post("/transfer", { id, version, source, slot }),
  admin: (query = "") => apiRequest<Admin>(admin + query),
  clearHistory: () => apiRequest<State>(url+"/history",{method:"DELETE"}),
  clearAdminHistory: () => apiRequest<Admin>(admin+"/history",{method:"DELETE"}),
  configure: (settings: Settings) => apiRequest<Settings>(admin, { method: "PUT", body: JSON.stringify(settings) }),
};
export const message = (e: unknown) => e instanceof Error && e.name === "TimeoutError" ? "Сервер не ответил вовремя."
  : e instanceof Error ? e.message : "Не удалось получить данные";
