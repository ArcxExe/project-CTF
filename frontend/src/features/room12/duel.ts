import { apiRequest } from "@/shared/api/client";

export const items = {
  scope: ["Осциллограф", "На две секунды показывает текущий патрон."],
  magnet: ["Магнит", "Извлекает патрон без выстрела. Ход остаётся у вас."],
  radio: ["Радио", "Передаёт номер и тип одного из будущих патронов."],
  coil: ["Катушка", "Удваивает урон следующего выстрела. Холостой тоже разряжает катушку."],
  energy: ["Энергетик", "Восстанавливает одну жизнь. В финале при двух жизнях и меньше не работает."],
  cuffs: ["Наручники", "Соперник пропускает следующий ход. Повторно надеть до снятия нельзя."],
} as const;

export type Item = keyof typeof items;
export type Shell = "live" | "blank";
export type Side = "player" | "keeper";
type Target = "self" | "opponent";
export type Action = Target | number;
type Fighter = { hp: number; kit: Item[] };
type Phase =
  | { kind: "turn" | "end" }
  | { kind: "show"; size: number; live: number }
  | { kind: "deal"; player: number; keeper: number }
  | { kind: "aim"; target: Target }
  | { kind: "use"; item: Item; slot: number; position?: number; reading?: Shell }
  | { kind: "eject"; shell: Shell; damage: number; actor: Side; charged: boolean; target?: Side; slot?: number }
  | { kind: "skip"; target: Side }
  | { kind: "health"; target: Side; damage: number };

export type Game = {
  round: number;
  turn: Side;
  player: Fighter;
  keeper: Fighter;
  ms: number;
  charged: boolean;
  cuffed?: Side;
  phase: Phase;
};

export const inventory = Object.keys(items) as Item[];
export const lives = [2, 4, 5];
export type Command = "start" | "next" | Target | `${number}`;
export type Reply = { cursor: string; frames: Game[] };

export function play(accountId: string, cursor: string | undefined, action: Command, signal: AbortSignal) {
  return apiRequest<Reply>("/api/lottery/duel", {
    method: "POST", signal, cache: "no-store",
    body: JSON.stringify({ accountId, cursor, action }),
  });
}

export function won(game: Game) {
  return game.phase.kind === "end" && game.keeper.hp === 0 && game.round === 3;
}

export function canUse(game: Game, item: Item) {
  const actor = game[game.turn];
  switch (item) {
    case "energy": return actor.hp < lives[game.round - 1] && (game.round < 3 || actor.hp > 2);
    case "cuffs": return !game.cuffed;
    case "coil": return !game.charged;
    default: return true;
  }
}
