import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as duel from "./duel";
import type { Game } from "./duel";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { DodepGuard } from "@/features/lottery/ui/DodepGuard";
import { ParticipantGames } from "@/features/lottery/ui/ParticipantGames";
import { dodepApi, type DodepTheme } from "@/shared/api/services/dodep";
import { ApiError } from "@/shared/api/client";
import * as casinoAudio from "@/features/lottery/lib/casinoAudio";
import { sound } from "./sound";
import Room12 from "./Room12";

vi.mock("@/features/lottery/model/useDodepAccess", () => ({
  useDodepAccess: () => ({ status: "open" }),
}));
vi.mock("@/features/drop/DropLink", () => ({ DropLink: () => null }));
vi.mock("@/features/poker/PokerLink", () => ({ PokerLink: () => null }));
vi.mock("@/features/roulette/RouletteLink", () => ({ RouletteLink: () => null }));

// Scripted server frames for the UI tests. Game rules are exercised in BasementDuelTest.
function scriptedDuel(onWin?: () => void) {
  let game: Game;
  let blank = true;
  let id = 0;
  return vi.spyOn(duel, "play").mockImplementation(async (_, cursor, action) => {
    expect(cursor).toBe(action === "start" ? undefined : String(id));
    const frames: Game[] = [];
    function add(ms: number, phase: Game["phase"]) {
      game = { ...game, ms, phase };
      frames.push(game);
    }
    function show() {
      blank = true;
      game.turn = "player";
      if (game.round > 1) add(950, { kind: "deal", player: 0, keeper: 0 });
      add(3500, { kind: "show", size: 2, live: 1 });
    }
    if (action === "start" || action === "next") {
      const round = action === "start" ? 1 : game.round + 1;
      const hp = duel.lives[round - 1];
      const kit: duel.Item[] = round === 1 ? [] : [round === 2 ? "scope" : "radio"];
      game = { round, turn: "player", ms: 0, charged: false, phase: { kind: "turn" },
        player: { hp, kit }, keeper: { hp, kit: [] } };
      show();
    } else if (action === "0") {
      const item = game.player.kit[0];
      const scope = item === "scope";
      game = { ...game, player: { ...game.player, kit: [] } };
      add(scope ? 2000 : 2500, { kind: "use", slot: 0, item,
        position: scope ? 0 : 1, reading: scope ? "blank" : "live" });
    } else {
      const self = action === "self";
      const target = self ? "player" : "keeper";
      add(1200, { kind: "aim", target: self ? "self" : "opponent" });
      if (blank) {
        blank = false;
        game = { ...game, turn: self ? "player" : "keeper" };
        add(1500, { kind: "eject", shell: "blank", actor: "player", target, charged: false, damage: 0 });
        if (!self) {
          add(1650, { kind: "turn" });
          add(1200, { kind: "aim", target: "opponent" });
        }
      }
      if (game.turn === "keeper" || frames.length === 1) {
        const actor = game.turn;
        const victim = actor === "keeper" ? "player" : target;
        game = { ...game, turn: actor === "keeper" ? "player" : "keeper",
          [victim]: { ...game[victim], hp: game[victim].hp - 1 } };
        add(1500, { kind: "eject", shell: "live", actor, target: victim, charged: false, damage: 1 });
        add(1650, { kind: "health", target: victim, damage: 1 });
        if (game[victim].hp) show();
      }
    }
    add(0, { kind: game.player.hp && game.keeper.hp ? "turn" : "end" });
    if (duel.won(game)) onWin?.();
    return { cursor: String(++id), frames };
  });
}

beforeEach(() => {
  useAuthStore.setState({ currentUser: {
    id: "a", fullName: "Test", role: "participant", email: "a@example.test", isBlocked: false,
  } });
  scriptedDuel();
});

function lobby(id: string) {
  useAuthStore.setState({ currentUser: {
    id, fullName: id, role: "participant", email: id + "@example.test", isBlocked: false,
  } });
  return render(<MemoryRouter>
    <Routes>
      <Route element={<DodepGuard />}>
        <Route path="/" element={<ParticipantGames>Колесо</ParticipantGames>} />
      </Route>
    </Routes>
  </MemoryRouter>);
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  useAuthStore.setState({ currentUser: null });
});


async function tick(ms: number) {
  await act(async () => {});
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}

async function fire(self: boolean) {
  click("Поднять оружие");
  fireEvent.click(screen.getByText(self ? /Выстрелить в себя/ : /Выстрелить в Дилера А.М./));
  await tick(1200);
  await tick(1500);
  if (screen.getByRole("main").dataset.view === "health") await tick(1650);
}

it("hides the room and unlocks the theme only after all three rounds", async () => {
  const accounts = new Map<string, DodepTheme>();
  scriptedDuel(() => accounts.set("a","night"));
  const api = vi.spyOn(dodepApi, "theme").mockImplementation(async (user, _, write) => {
    if (write) accounts.set(user, write);
    return accounts.get(user) ?? null;
  });
  const first = lobby("a");
  expect(screen.queryByText("Ночная тема")).toBeNull();
  for (const suit of ["Пики", "Черви", "Пики", "Трефы", "Черви", "Бубны"]) click(suit);
  expect(screen.queryByText(/Начать дуэль/)).toBeNull();
  for (const suit of ["Пики", "Бубны", "Пики", "Трефы", "Черви", "Бубны"]) click(suit);
  const start = await screen.findByText(/Начать дуэль/);
  expect(document.title).toBe("Додеп: Подвал");
  vi.useFakeTimers();
  localStorage.setItem("lottery_sound_muted", "true");
  fireEvent.click(start);
  // A fixed draw yields a blank then a live round and only scopes.
  for (const hp of [2, 4, 5]) {
    for (let i = 0; i < hp; i++) {
      if (hp !== 2) await tick(950);
      await tick(3500);
      expect(screen.queryByAltText("Боевой")).toBeNull();
      if (hp === 4 && !i) {
        fireEvent.click(screen.getAllByRole("button", { name: "Осциллограф" })[0]);
        await tick(1999);
        expect(screen.getByAltText("Холостой")).toBeVisible();
        await tick(1);
        expect(screen.queryByAltText("Холостой")).toBeNull();
        expect(screen.queryByText("Холостой")).toBeNull();
      }
      if (hp === 5 && !i) {
        fireEvent.click(screen.getAllByRole("button", { name: "Радио" })[0]);
        await tick(2499);
        expect(screen.getByText("Второй патрон — Боевой")).toBeVisible();
        await tick(1);
        expect(screen.queryByText(/Второй патрон/)).toBeNull();
      }
      await fire(true);
      if (hp === 2 && !i) {
        click("Поднять оружие");
        fireEvent.click(screen.getByText(/Выстрелить в Дилера А.М./));
        await tick(1200);
        expect(first.container.querySelector(".r12-operator")).toHaveAttribute("data-fallen", "true");
        expect(screen.getByLabelText("Дилер А.М. · 2 из 2")).toBeVisible();
        await tick(1500);
        expect(screen.getByRole("main")).toHaveAttribute("data-view", "health");
        expect(screen.getByLabelText("Дилер А.М. · 1 из 2")).toBeVisible();
        await tick(1650);
      } else await fire(false);
    }
    if (hp < 5) {
      expect(accounts.has("a")).toBe(false);
      fireEvent.click(screen.getByText(/Следующий раунд/));
    }
  }
  expect(first.container.querySelector(".r12-prize")).toBeVisible();
  expect(api.mock.calls.every(([, , write]) => !write)).toBe(true);
  expect(localStorage.getItem("dodep:room12:a")).toBeNull();
  fireEvent.click(screen.getByText(/В меню Додепа/));
  await tick(0);
  const toggle = screen.getByText("Ночная тема");
  expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(toggle.previousElementSibling).toHaveClass("casino-suits");
  first.unmount();
  localStorage.clear();
  const second = lobby("b");
  await tick(0);
  expect(screen.queryByText("Ночная тема")).toBeNull();
  second.unmount();
  const back = lobby("a");
  await tick(0);
  expect(screen.getByText("Ночная тема")).toHaveAttribute("aria-pressed", "true");
  click("Ночная тема");
  await tick(0);
  expect(accounts.get("a")).toBe("classic");
  back.unmount();
  localStorage.clear();
  lobby("a");
  await tick(0);
  expect(screen.getByText("Ночная тема")).toHaveAttribute("aria-pressed", "false");
});

it("ignores unverified browser rewards even after a failed read", async () => {
  localStorage.setItem("dodep:room12:a", "night");
  const api = vi.spyOn(dodepApi, "theme").mockRejectedValueOnce(new Error()).mockResolvedValue(null);
  lobby("a");
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось загрузить");
  await act(async () => click("Повторить"));
  expect(screen.queryByText("Ночная тема")).toBeNull();
  expect(api.mock.calls.every(([, , write]) => !write)).toBe(true);
});

it("retries a lost reply with the same cursor", async () => {
  vi.useFakeTimers();
  render(<Room12 exit={vi.fn()} />);
  fireEvent.click(screen.getByText(/Начать дуэль/));
  await tick(3500);
  vi.mocked(duel.play).mockRejectedValueOnce(new Error());
  click("Поднять оружие");
  fireEvent.click(screen.getByText(/Выстрелить в себя/));
  await tick(0);
  fireEvent.click(screen.getByText(/Повторить запрос/));
  await tick(1200);
  expect(vi.mocked(duel.play).mock.calls.slice(1).map(c => c.slice(1,3))).toEqual([["1","self"],["1","self"]]);
  expect(screen.getByAltText("Холостой")).toBeVisible();
});

it("does not show another player's delayed theme after switching accounts", async () => {
  let complete!: (value: DodepTheme) => void;
  vi.spyOn(dodepApi,"theme").mockReturnValueOnce(new Promise(resolve => { complete = resolve; }))
    .mockResolvedValue(null);
  const first = lobby("a");
  first.unmount();
  lobby("b");
  await act(async () => complete("night"));
  expect(screen.queryByText("Ночная тема")).toBeNull();
});

it.each([1,2,3])("restarts the entire duel after losing round %i", async round => {
  vi.useFakeTimers();
  localStorage.setItem("lottery_sound_muted","true");
  render(<Room12 exit={vi.fn()} />);
  fireEvent.click(screen.getByText(/Начать дуэль/));
  for (let r = 1; r <= round; r++) {
    for (let i = 0; i < [2,4,5][r-1]; i++) {
      if (r > 1) await tick(950);
      await tick(3500);
      await fire(true);
      await fire(r === round);
    }
    if (r < round) fireEvent.click(screen.getByText(/Следующий раунд/));
  }
  expect(screen.getByText("Связь прервана")).toBeVisible();
  fireEvent.click(screen.getByText(/Начать заново/));
  await tick(0);
  expect(screen.getByText("Раунд 01")).toBeVisible();
  expect(screen.getByLabelText("Вы · 2 из 2")).toBeVisible();
  expect(screen.getByLabelText("Дилер А.М. · 2 из 2")).toBeVisible();
  expect(screen.queryByAltText("Осциллограф")).toBeNull();
});

it("removes the preview and the spent shell exactly on time and cancels on exit", async () => {
  vi.useFakeTimers();
  const room = render(<Room12 exit={vi.fn()} />);
  fireEvent.click(screen.getByText(/Начать дуэль/));
  await tick(3499);
  expect(screen.getByText(/1 боевой/)).toBeVisible();
  expect(screen.getByLabelText("Поднять оружие")).toBeDisabled();
  await tick(1);
  expect(screen.queryByText(/1 боевой/)).toBeNull();
  expect(screen.queryByAltText("Холостой")).toBeNull();
  expect(screen.queryByText(/Выстрелить/)).toBeNull();
  click("Поднять оружие");
  fireEvent.click(screen.getByText(/Выстрелить в Дилера А.М./));
  await tick(1200);
  await tick(1499);
  expect(screen.getByAltText("Холостой")).toBeVisible();
  await tick(1);
  expect(screen.queryByAltText("Холостой")).toBeNull();
  room.unmount();
  await tick(10000);
});

it("follows the turn and allows manual camera control without resetting timers", async () => {
  vi.useFakeTimers();
  const { container } = render(<Room12 exit={vi.fn()} />);
  const view = () => screen.getByRole("main").getAttribute("data-view");
  expect(view()).toBe("keeper");
  fireEvent.click(screen.getByText(/Начать дуэль/));
  await tick(0);
  expect(view()).toBe("ammo");
  expect(container.querySelectorAll(".r12-keeper > *")).toHaveLength(8);
  expect(container.querySelectorAll(".r12-player > *")).toHaveLength(8);
  expect(container.querySelectorAll(".r12-load > span")).toHaveLength(8);
  await tick(2400);
  fireEvent.keyDown(window, { code: "KeyS" });
  expect(view()).toBe("ammo");
  await tick(1100);
  expect(view()).toBe("table");
  fireEvent.wheel(window, { deltaY: -40 });
  expect(view()).toBe("keeper");
  fireEvent.wheel(window, { deltaY: 40 });
  expect(view()).toBe("table");
  fireEvent.keyDown(window, { code: "KeyS" });
  expect(view()).toBe("keeper");
  fireEvent.keyDown(window, { code: "KeyW" });
  expect(view()).toBe("table");
  expect(screen.queryByAltText("Боевой")).toBeNull();
  fireEvent.click(screen.getByText(/Взгляд на Дилера А.М./));
  expect(view()).toBe("keeper");
  fireEvent.click(screen.getByText(/Наклониться к столу/));
  expect(view()).toBe("table");
  await fire(false);
  expect(view()).toBe("keeper");
  fireEvent.keyDown(window, { key: "ArrowDown" });
  expect(view()).toBe("table");
  fireEvent.keyDown(window, { key: "ArrowUp" });
  expect(view()).toBe("keeper");
  await tick(1650);
  expect(container.querySelector(".r12-operator")).toHaveAttribute("data-face", "angry");
  await tick(1200);
  expect(view()).toBe("keeper");
  expect(container.querySelector(".r12-room")).toHaveAttribute("data-impact", "player");
  expect(screen.getByLabelText("Вы · 2 из 2")).toBeVisible();
  fireEvent.keyDown(window, { key: "ArrowDown" });
  expect(view()).toBe("keeper");
  await tick(1500);
  expect(view()).toBe("health");
  expect(screen.getByLabelText("Вы · 1 из 2")).toBeVisible();
  expect(container.querySelectorAll('[data-lost="true"]')).toHaveLength(1);
  await tick(1650);
  expect(view()).toBe("ammo");
  await tick(3500);
  expect(view()).toBe("table");
});

it("shows server message for 403 and exits to the lobby instead of retrying", async () => {
  vi.mocked(duel.play).mockRejectedValueOnce(new ApiError("Аккаунт изменился", 403));
  const exit = vi.fn();
  render(<Room12 exit={exit} />);
  fireEvent.click(screen.getByText(/Начать дуэль/));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Аккаунт изменился");
  fireEvent.click(screen.getByText("[ В меню Додепа ]"));
  expect(exit).toHaveBeenCalledTimes(1);
});

it("shows server message for 429 and keeps retry button", async () => {
  vi.mocked(duel.play).mockRejectedValueOnce(new ApiError("Ещё не ваш ход", 429));
  render(<Room12 exit={vi.fn()} />);
  fireEvent.click(screen.getByText(/Начать дуэль/));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Ещё не ваш ход");
  expect(screen.getByText("[ Повторить запрос ]")).toBeVisible();
});

it("closes rules overlay on Escape pressed on window", () => {
  render(<Room12 exit={vi.fn()} />);
  fireEvent.click(screen.getByText("[ Правила и предметы ]"));
  expect(screen.getByText("Порядок дуэли")).toBeVisible();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByText("Порядок дуэли")).toBeNull();
});

it("swallows Web Audio errors in sound()", () => {
  vi.spyOn(casinoAudio, "getAudioContext").mockReturnValue({
    createBuffer: () => { throw new Error("audio unavailable"); },
  } as unknown as AudioContext);
  expect(() => sound({ kind: "show", size: 2, live: 1 })).not.toThrow();
  expect(() => sound({ kind: "health", target: "player", damage: 1 })).not.toThrow();
});
