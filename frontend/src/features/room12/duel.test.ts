import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "@/shared/api/client";
import { canUse, inventory, play, won, type Game } from "./duel";

const frame: Game = {
  round: 3, turn: "player", charged: false, ms: 0, phase: { kind: "turn" },
  player: { hp: 5, kit: [...inventory] }, keeper: { hp: 3, kit: [] },
};

afterEach(() => { vi.restoreAllMocks(); });

describe("Додеп: Подвал", () => {
  it("sends only a decision tied to the current account and server cursor", async () => {
    const api = vi.spyOn(client, "apiRequest").mockResolvedValue({ cursor: "new", frames: [frame] });
    const signal = new AbortController().signal;
    await play("user", undefined, "start", signal);
    await play("user", "new", "0", signal);
    expect(api.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { accountId: "user", action: "start" },
      { accountId: "user", cursor: "new", action: "0" },
    ]);
  });

  it.each([[2,2,true], [3,2,false], [3,3,true], [3,5,false]])("checks energy in round %i at %i hp", (round,hp,allowed) => {
    expect(canUse({ ...frame, round, player: { ...frame.player, hp } }, "energy")).toBe(allowed);
  });

  it("blocks repeated charges and cuffs", () => {
    expect(canUse({ ...frame, charged: true }, "coil")).toBe(false);
    expect(canUse({ ...frame, cuffed: "keeper" }, "cuffs")).toBe(false);
  });

  it("waits for the final health animation before showing victory", () => {
    const last: Game = { ...frame, keeper: { hp: 0, kit: [] }, phase: { kind: "end" } };
    expect(won(last)).toBe(true);
    expect(won({ ...last, round: 2 })).toBe(false);
    expect(won({ ...last, phase: { kind: "health", target: "keeper", damage: 1 } })).toBe(false);
  });
});
