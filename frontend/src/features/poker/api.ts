import { apiRequest } from "@/shared/api/client";

export type Source = "CTF" | "LAB" | "KT";
export type Target = { source: Source; slot: number | null; label: string; current: number; max: number; accepted: boolean; rate: number };
export type Lot = Pick<Target, "source" | "slot" | "rate"> & { id: string; funded: number; lost: number; originalMax: number; competition: string | null };
export type Wallet = { revision: number; version: number; canDeposit: boolean; balance: number; profit: number; lots: Lot[]; targets: Target[]; competition: string | null };
export type Room = {
  id: string; title: string; practice: boolean; groupOnly: boolean; blind: number;
  seconds: number; count: number; capacity: number; live: boolean; version: number; locked: boolean;
};
export type Stats = { wins: number; losses: number; ties: number; chipsWon: number; chipsLost: number };
export type PublicProfile = { avatar: string | null; stats: Stats };
export type ChatMessage = { id: number; at: number; author: string; name: string; text: string };
export type Profile = PublicProfile & { nickname: string | null; ctfName: string };
export type Player = {
  profileKey?: string;
  canKick?: boolean; kickPending?: boolean; host?: boolean;
  name: string; stack: number; bet: number; paid: number; won: number; ready: boolean;
  folded: boolean; leaving: boolean; last: string; bank: number; cards: number[]; rank: string; awardIndex: number; slot: number; dealt: boolean;
};
export type Combination = { rank: string; cards: number[] };
export type Award = { name: string; amount: number; cards: number[]; combination: Combination | null };
export type Play = {
  chatVersion?: number;
  room: Room; players: Player[]; me: number; dealer: number; turn: number; deadline: number; hand: number;
  street: string; board: number[]; pot: number; call: number; minimum: number; maximum: number;
  mayRaise: boolean; closing: boolean; log: string[];
  combination: Combination | null; awards: Award[]; rebuyMax: number;
};
export type Access = { enabled: boolean; seated: boolean; balance: number };
export type Rates = Pick<Settings, "ctf" | "lab" | "kt">;
export type RatePoint = Rates & { at: number };
export type State = {
  rates: Rates | null;
  access: Access; practiceOnly: boolean; grouped: boolean; blind: number; seconds: number;
  serverTime: number; version: number; rooms: Room[]; play: Play | null;
};
export type Command = {
  move: "CREATE" | "JOIN" | "LEAVE" | "KICK" | "REBUY" | "READY" | "FOLD" | "CHECK" | "CALL" | "ALL_IN" | "RAISE";
  targetKey?: string;
  amount?: number; capacity?: number; practice?: boolean; groupOnly?: boolean; id?: string; version?: number;
  hand?: number; ready?: boolean; password?: string;
};
export type StudentRule = "ALLOW" | "DENY";
export type AccessStudent = {
  id: string; name: string; groupId: string | null; username: string | null; nickname: string | null;
};
export type Settings = {
  enabled: boolean; ctf: number; lab: number; kt: number; blind: number; seconds: number;
  groups: string[]; practiceOnly: boolean;
  onlySelected: boolean; studentRules: Partial<Record<string, StudentRule>>;
};
export type Admin = { config: { revision: number; settings: Settings }; groups: { id: string; name: string }[];
  students: AccessStudent[];
  rooms: Room[]; historyStudents: import("@/shared/types/lottery").GameHistoryInfo["players"] };
type HandStats = {
  slot?: number; cards?: number[]; rank?: string; actions?: string[]; folded?: boolean;
  start?: number; paid?: number; won?: number; end?: number; winner?: boolean;
};
export type Participant = HandStats & { student: string; groupName?: string; delta: number };
export type Entry = {
  student: string; groupName: string; at: string; event: "HAND" | "PRACTICE" | "DEPOSIT" | "RETURN" | "PROFIT";
  delta: number; balance: number; detail: HandStats & { title: string; hand?: number; points?: number; rate?: number;
    board?: number[]; log?: string[]; players?: Participant[] };
};
export type Leader = { name: string; groupName: string; hands: number; net: number };
export const message = (error: unknown) => error instanceof Error ? error.message : "Не удалось обновить данные";
export const signed = (n: number) => (n > 0 ? "+" : "") + n.toLocaleString("ru-RU");
const url = "/api/poker";
const adminUrl = "/api/admin/poker";
export const validTablePassword = (value: string) =>
  !!value.trim() && [...value].length >= 4 && new TextEncoder().encode(value).length <= 72;
export const poker = {
  changePassword: (table: string, password: string) => apiRequest<void>(url + "/tables/" + table + "/password",
    { method: "PUT", body: JSON.stringify({ password }) }),
  profile: () => apiRequest<Profile>(url + "/profile"),
  saveProfile: (body: Pick<Profile, "nickname" | "avatar">) =>
    apiRequest<Profile>(url + "/profile", { method: "PUT", body: JSON.stringify(body) }),
  profiles: () => apiRequest<Record<string, PublicProfile>>(url + "/profiles"),
  chat: (table: string) => apiRequest<ChatMessage[]>(url + "/tables/" + table + "/chat"),
  postChat: (table: string, text: string) => apiRequest<ChatMessage[]>(url + "/tables/" + table + "/chat",
    { method: "POST", body: JSON.stringify({ text }) }),
  access: (signal?: AbortSignal) => apiRequest<Access>(url + "/access", { signal }),
  state: () => apiRequest<State>(url),
  move: (body: Command) => apiRequest<State>(url, { method: "POST", body: JSON.stringify(body) }),
  wallet: () => apiRequest<Wallet>(url + "/wallet"),
  transfer: (body: object) => apiRequest<void>(url + "/wallet", { method: "POST", body: JSON.stringify(body) }),
  history: (admin: boolean, page: number, query = "") =>
    apiRequest<Entry[]>((admin ? adminUrl : url) + "/history?page=" + page + (admin && query ? "&" + query : "")),
  rateHistory: () => apiRequest<RatePoint[]>(url + "/rates"),
  leaders: () => apiRequest<Leader[]>(url + "/leaders"),
  admin: () => apiRequest<Admin>(adminUrl),
  configure: (config: Admin["config"]) => apiRequest<Admin>(adminUrl, { method: "PUT", body: JSON.stringify(config) }),
};
