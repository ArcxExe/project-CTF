import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { poker, type Play, type Player } from "./api";
import { Table } from "./Table";

const base: Player = { name: "Саша", stack: 0, bet: 0, paid: 300, won: 0, ready: false, folded: false,
  leaving: false, last: "", bank: 60, cards: [1,15], rank: "Старшая карта", awardIndex: -1, slot: 0, dealt: true };
const outcome: Play = {
  room: { id: "abc", title: "Стол", practice: false, groupOnly: false, blind: 10, seconds: 30,
    count: 2, capacity: 2, live: false, version: 6, locked: false },
  players: [base, { ...base, slot: 1, name: "Анна", stack: 600, won: 600, cards: [0,13], rank: "Пара", awardIndex: 0 }],
  me: 0, dealer: 0, hand: 1, turn: -1, deadline: 0, street: "Ривер", board: [38,21,11,30,18], pot: 600,
  call: 0, minimum: 10, maximum: 0, mayRaise: false, closing: false, log: [], rebuyMax: 90,
  combination: { rank: "Старшая карта", cards: [38] },
  awards: [{ name: "Анна", amount: 600, cards: [0,13], combination: { rank: "Пара", cards: [0,13] } }],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const count = (selector: string) => document.querySelectorAll(selector).length;
it("only offers password rotation to the private host and preserves the form across hands", async () => {
  const change = vi.spyOn(poker,"changePassword").mockResolvedValue(undefined);
  const play = {...outcome, players:[{...base,host:true},outcome.players[1]]};
  const locked = {...play,room:{...play.room,locked:true}};
  const table = render(draw(play));
  expect(screen.queryByLabelText("Сменить пароль стола")).toBeNull();
  table.rerender(draw({...locked,me:1}));
  expect(screen.queryByLabelText("Сменить пароль стола")).toBeNull();
  table.rerender(draw(locked));
  fireEvent.click(screen.getByLabelText("Сменить пароль стола"));
  const input = screen.getByLabelText("Новый пароль");
  expect(input).toHaveAttribute("type","password");
  fireEvent.change(input,{target:{value:"я".repeat(37)}});
  expect(screen.getByRole("button",{name:"Сменить пароль"})).toBeDisabled();
  fireEvent.change(input,{target:{value:"тест-1234"}});
  table.rerender(draw({...locked,hand:2}));
  expect(screen.getByLabelText("Новый пароль")).toHaveValue("тест-1234");
  await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Сменить пароль"})); });
  expect(change).toHaveBeenCalledExactlyOnceWith("abc","тест-1234");
  expect(screen.getByText(/Пароль изменён/)).toBeVisible();
  expect(screen.queryByLabelText("Новый пароль")).toBeNull();
});

it("keeps poker muted across hands and visits without muting other games", () => {
  localStorage.removeItem("poker_sound_muted");
  const wheel = localStorage.getItem("lottery_sound_muted");
  const table = render(draw(outcome));
  fireEvent.click(screen.getByLabelText("Выключить звук"));
  table.rerender(draw({ ...outcome, hand: 2 }));
  expect(screen.getByLabelText("Включить звук")).toBeVisible();
  table.unmount();
  render(draw(outcome));
  fireEvent.click(screen.getByLabelText("Включить звук"));
  expect(screen.getByLabelText("Выключить звук")).toBeVisible();
  expect(localStorage.getItem("lottery_sound_muted")).toBe(wheel);
  localStorage.removeItem("poker_sound_muted");
});

it("sounds a turn and a bet once across repeated polls and stops audio on mute", () => {
  const start = vi.fn();
  const close = vi.fn().mockResolvedValue(undefined);
  const node = { connect: () => node, frequency: { value: 0 }, start, stop: vi.fn(),
    gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() } };
  vi.stubGlobal("AudioContext", class {
    state = "running"; currentTime = 0; close = close;
    createOscillator = () => node;
    createGain = () => node;
  });
  const live = { ...outcome, room: { ...outcome.room, live: true }, board: [], awards: [], turn: 1, deadline: 80000 };
  const { rerender } = render(draw(live));
  fireEvent.pointerDown(screen.getByLabelText("Покерный стол"));
  const next = { ...live, turn: 0, pot: 630 };
  rerender(draw(next));
  expect(start).toHaveBeenCalledTimes(5);
  rerender(draw({ ...next }));
  advance(1000);
  expect(start).toHaveBeenCalledTimes(5);
  fireEvent.click(screen.getByLabelText("Выключить звук"));
  expect(close).toHaveBeenCalledOnce();
  rerender(draw({ ...live, pot: 660 }));
  expect(start).toHaveBeenCalledTimes(5);
  localStorage.removeItem("poker_sound_muted");
});

it("keeps rebuy available during a skipped hand without drawing cards or offering a move", () => {
  const send = vi.fn();
  const idle = { ...base, cards: [], dealt: false, paid: 0, rank: "", slot: 0 };
  const others = [1,2].map(slot => ({ ...base, slot, stack: 290, cards: [], paid: 10 }));
  const live = { ...outcome, board: [], turn: 1, dealer: 1, deadline: 20000, awards: [],
    room: { ...outcome.room, count: 3, capacity: 3, live: true }, players: [idle,...others] };
  const { rerender } = render(draw(live,send));
  expect(count(".pk-self .pk-card")).toBe(0);
  expect(count(".pk-player .pk-card")).toBe(4);
  expect(screen.queryByText("Пас")).toBeNull();
  fireEvent.click(screen.getByText("Пополнить"));
  expect(send).toHaveBeenCalledWith({ move: "REBUY", amount: 90 });
  rerender(draw({ ...live, players: [{ ...idle, stack: 90 },...others] },send));
  expect(screen.getByText(/Подтвердите готовность/)).toBeInTheDocument();
  expect(screen.queryByText("Я готов")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Выйти из-за стола" }));
  expect(send).toHaveBeenCalledWith({ move: "LEAVE" });
});

it("counts funded players, shows open seats and sends explicit readiness", () => {
  const send = vi.fn();
  const seats = [0,1,2].map(slot => ({ ...base, slot, stack: slot === 2 ? 0 : 300, ready: slot === 1,
    cards: [], dealt: false, paid: 0, rank: "" }));
  render(draw({ ...outcome, hand: 0, dealer: -1, players: seats, board: [], awards: [],
    room: { ...outcome.room, capacity: 6, count: 3 } }, send));
  expect(count('[data-layout="waiting"] .pk-vacancy')).toBe(3);
  expect(screen.getByText("Готовы 1 / 2")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Я готов"));
  expect(send).toHaveBeenCalledWith({ move: "READY", hand: 0, ready: true });
});

it("centers each viewer, mirrors adjacent seats and previews double pot without betting", () => {
  const send = vi.fn();
  const live = { ...outcome, turn: 0, board: [], pot: 35, minimum: 25, maximum: 300, call: 5, deadline: 10000,
    room: { ...outcome.room, live: true, capacity: 6 }, mayRaise: true, awards: [],
    players: [{ ...base, stack: 250, bet: 15 }, { ...base, slot: 1, bet: 20, stack: 250, cards: [] }] };
  const { rerender } = render(draw(live,send));
  expect(count(".pk-dealer")).toBe(1);
  expect(count(".pk-player")).toBe(2);
  expect(count(".pk-bet .pk-chips")).toBe(2);
  expect(count(".pk-pos-6.pk-self")).toBe(1);
  expect(count('.pk-pos-3[data-seat="2"]')).toBe(1);
  fireEvent.click(screen.getByText("2× банк"));
  expect(screen.getByRole("spinbutton")).toHaveValue(70);
  const slider = screen.getByRole("slider", { name: "Размер повышения" });
  expect(slider).toHaveAttribute("aria-orientation", "vertical");
  expect(slider).toHaveValue("70");
  fireEvent.change(slider, { target: { value: "300" } });
  expect(screen.getByRole("spinbutton")).toHaveValue(300);
  expect(screen.getByLabelText("Увеличить на блайнд")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Уменьшить на блайнд"));
  expect(slider).toHaveValue("290");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "20" } });
  expect(screen.getByText("Повысить")).toBeDisabled();
  expect(slider).toHaveValue("25");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "70" } });
  expect(slider).toHaveValue("70");
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Повысить"));
  expect(send).toHaveBeenCalledWith({ move: "RAISE", amount: 70 });
  rerender(draw({ ...live, me: 1 }));
  expect(count(".pk-pos-6.pk-self")).toBe(1);
  expect(count('.pk-pos-2[data-seat="1"]')).toBe(1);
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByText("Ждём хода соперника")).toBeInTheDocument();
});

it("preserves circular seat order and the dealer for every viewer at tables of 2 to 6", () => {
  const { rerender } = render(draw(outcome));
  for (let capacity = 2; capacity <= 6; capacity++) {
    const players = Array.from({ length: capacity }, (_, slot) => ({ ...base, slot, stack: 100 }));
    for (let me = 0; me < capacity; me++) {
      rerender(draw({ ...outcome, players, me, room: { ...outcome.room, count: capacity, capacity } }));
      const slots = [6,3,4,5,0,1,2].flatMap(pos => {
        const seat = document.querySelector(".pk-pos-" + pos)?.getAttribute("data-seat");
        return seat ? [Number(seat) - 1] : [];
      });
      expect(slots).toEqual(players.map((_, i) => (me + i) % capacity));
      expect(count('.pk-self.pk-pos-6')).toBe(1);
      expect(document.querySelector(".pk-self .pk-name")?.textContent).toBe("Вы");
      expect(document.querySelector(".pk-player:not(.pk-self) .pk-name")?.textContent).toBe(base.name);
      expect(count('[data-seat="1"] [title="Баттон"]')).toBe(1);
    }
  }
});
function draw(play: Play, send = vi.fn()) {
  return <Table play={play} busy={false} serverTime={0} send={send} history={vi.fn()} />;
}

it("only offers removal for another eligible seat and confirms its current key", async () => {
  vi.spyOn(poker, "profiles").mockResolvedValue({});
  const send = vi.fn();
  const players = outcome.players.map((s,i) => ({ ...s, profileKey: i ? "second" : "first",
    cards: [], dealt: false, stack: 300, canKick: true }));
  const idle = { ...outcome, players, board: [], awards: [], hand: 0 };
  const table = render(draw(idle,send));
  await act(async () => {});
  fireEvent.click(screen.getByLabelText("Профиль Саша"));
  expect(screen.queryByText("Выгнать из комнаты")).toBeNull();
  fireEvent.click(screen.getByLabelText("Профиль Анна"));
  fireEvent.click(screen.getByText("Выгнать из комнаты"));
  expect(screen.getByText(/Место освободится сразу/)).toBeVisible();
  fireEvent.click(screen.getByText("Отмена"));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Выгнать из комнаты"));
  fireEvent.click(screen.getByText("Выгнать"));
  expect(send).toHaveBeenCalledWith({ move: "KICK", targetKey: "second" });
  await act(async () => table.rerender(draw({ ...idle, players: [players[0]] },send)));
  expect(screen.queryByRole("complementary")).toBeNull();
});

it("explains deferred removal and keeps the hand playable while the kick is pending", async () => {
  vi.spyOn(poker, "profiles").mockResolvedValue({});
  const send = vi.fn();
  const players = outcome.players.map((s,i) => ({ ...s, profileKey: i ? "second" : "first", canKick: i === 1 }));
  const live = { ...outcome, players, room: { ...outcome.room, live: true }, board: [], awards: [], turn: 1, deadline: 80000 };
  const table = render(draw(live,send));
  await act(async () => {});
  fireEvent.click(screen.getByLabelText("Профиль Анна"));
  fireEvent.click(screen.getByText("Выгнать из комнаты"));
  expect(screen.getByText(/после расчёта раздачи/)).toBeVisible();
  fireEvent.click(screen.getByText("Выгнать"));
  const pending = { ...live, players: [players[0], { ...players[1], canKick: false, kickPending: true }] };
  table.rerender(draw(pending,send));
  expect(screen.queryByText("Выгнать из комнаты")).toBeNull();
  expect(screen.getByText("Выход после раздачи")).toBeVisible();
  table.rerender(draw({ ...pending, me: 1 },send));
  expect(screen.getByText(/Вы сможете войти снова/)).toBeVisible();
  expect(screen.getByText("Пас")).toBeEnabled();
});

it("keeps actions available while inspecting a seat and only reloads stats for a new result", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const profiles = vi.spyOn(poker, "profiles").mockResolvedValue({
    second: { avatar: null, stats: { wins: 8, losses: 2, ties: 1, chipsWon: 67, chipsLost: 15 } },
  });
  const send = vi.fn();
  const players = outcome.players.map((s,i) => ({ ...s, profileKey: i ? "second" : "first" }));
  const live = { ...outcome, players, room: { ...outcome.room, live: true }, awards: [], turn: 0, deadline: 80000 };
  const table = render(draw(live,send));
  await act(async () => {});
  fireEvent.click(screen.getByLabelText("Профиль Анна"));
  expect(screen.getByText("Победы · 8")).toBeVisible();
  expect(screen.queryByText("Выгнать из комнаты")).toBeNull();
  expect(screen.getByText("+52 ф.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  table.rerender(draw({ ...live },send));
  expect(profiles).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Пас"));
  expect(send).toHaveBeenCalledWith({ move: "FOLD" });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("complementary")).toBeNull();
  await act(async () => table.rerender(draw({ ...outcome, players },send)));
  expect(profiles).toHaveBeenCalledTimes(2);
});

it("keeps table chat and drafts through hands, polls only on changes and allows play", async () => {
  vi.spyOn(poker, "profiles").mockResolvedValue({});
  const first = { id: 1, author: "second", name: "Анна", at: 1000, text: "Привет!" };
  const next = { ...first, id: 2, text: "Как дела?" };
  const load = vi.spyOn(poker, "chat").mockResolvedValueOnce([first]).mockResolvedValue([first, next]);
  const players = outcome.players.map((s,i) => ({ ...s, profileKey: i ? "second" : "first", host: !i }));
  const live = { ...outcome, players, room: { ...outcome.room, live: true }, board: [], awards: [],
    turn: 0, deadline: 80000, chatVersion: 1 };
  const send = vi.fn();
  const table = render(draw(live, send));
  expect(screen.getByLabelText("Новые сообщения")).toBeVisible();
  expect(load).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByLabelText("Чат стола")); });
  expect(screen.getByRole("log")).toHaveTextContent("Привет!");
  expect(load).toHaveBeenCalledWith("abc");
  fireEvent.change(screen.getByLabelText("Сообщение"), { target: { value: "Спасибо" } });
  fireEvent.click(screen.getByText("Пас"));
  expect(send).toHaveBeenCalledWith({ move: "FOLD" });
  table.rerender(draw({ ...live, hand: 2 }));
  expect(load).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("Сообщение")).toHaveValue("Спасибо");
  await act(async () => { table.rerender(draw({ ...live, hand: 2, chatVersion: 2 })); });
  expect(screen.getByRole("log")).toHaveTextContent("Как дела?");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByLabelText("Новые сообщения")).toBeNull();
  table.rerender(draw({ ...live, room: { ...live.room, id: "another" }, chatVersion: 0 }));
  fireEvent.click(screen.getByLabelText("Чат стола"));
  expect(screen.getByLabelText("Сообщение")).toHaveValue("");
  expect(screen.getByRole("log")).not.toHaveTextContent("Привет!");
});

it("retains failed messages for retry and renders text without markup", async () => {
  const post = vi.spyOn(poker, "postChat").mockRejectedValueOnce(new Error()).mockResolvedValue([
    { id: 7, at: 500, name: "Саша", author: "first", text: "<b>привет</b>" }
  ]);
  render(draw(outcome));
  fireEvent.click(screen.getByLabelText("Чат стола"));
  const input = screen.getByLabelText("Сообщение");
  const button = screen.getByLabelText("Отправить сообщение");
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: " <b>привет</b> " } });
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole("alert")).toHaveTextContent("Не удалось отправить");
  expect(input).toHaveValue(" <b>привет</b> ");
  await act(async () => { fireEvent.click(button); });
  expect(post).toHaveBeenCalledWith("abc", "<b>привет</b>");
  expect(screen.getByRole("log")).toHaveTextContent("<b>привет</b>");
  expect(input).toHaveValue("");
});

it("orders hands strongest first and highlights my cards even at another player's win", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const table = render(draw(outcome));
  fireEvent.click(screen.getByRole("button", { name: "Комбинации" }));
  advance(900);
  const rows = screen.getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("Роял-флеш");
  expect(rows[9]).toHaveTextContent("Старшая карта");
  expect(rows[9]).toHaveAttribute("aria-current","true");
  expect(screen.getByText("Победитель")).toBeVisible();
  expect(document.querySelector(".pk-results button span")).toHaveTextContent("Анна");
  table.rerender(draw({ ...outcome, me: 1 }));
  expect(document.querySelector(".pk-results button span")?.textContent).toBe("Вы");
  expect(document.querySelector(".pk-winner .pk-portrait svg")).toBeInTheDocument();
  table.rerender(draw({ ...outcome, hand: 2, combination: { rank: "Стрит-флеш", cards: [9,10,11,12,0] } }));
  advance(900);
  expect(screen.getAllByRole("listitem")[0]).toHaveAttribute("aria-current","true");
  fireEvent.click(screen.getByLabelText("Закрыть панель"));
  expect(screen.queryByRole("complementary")).toBeNull();
});

it("deals three backs in order, flips them, then shows each later street, winner and rebuy", () => {
  const send = vi.fn();
  const { rerender } = render(draw(outcome, send));
  const check = (placed: number, open: number) => {
    const nodes = [...document.querySelectorAll(".pk-center .pk-card")];
    expect(nodes.map(el => !!el.querySelector(".bj-back"))).toEqual(nodes.map((_,i) => i < placed));
    expect(nodes.map(el => !!el.querySelector(".bj-face"))).toEqual(nodes.map((_,i) => i < open));
    expect(screen.queryByText("Победитель")).toBeNull();
  };
  advance(0); check(1,0);
  advance(170); check(2,0);
  advance(170); check(3,0);
  advance(340); check(3,1);
  rerender(draw({ ...outcome }, send));
  advance(210); check(3,2);
  advance(210); check(3,3);
  advance(420); advance(0); check(4,3);
  advance(340); check(4,4);
  advance(420); advance(0); check(5,4);
  advance(340); check(5,5);
  expect(count(".pk-pos-3 .bj-face")).toBe(0);
  expect(count(".pk-pos-3 .pk-portrait .pk-pocket:not(.is-open) .bj-back")).toBe(2);
  expect(count(".pk-self > .pk-cards .bj-face")).toBe(2);
  advance(420);
  expect(count(".pk-pos-3 .pk-portrait .pk-pocket.is-open .bj-face")).toBe(2);
  expect(screen.queryByText("Победитель")).toBeNull();
  advance(850);
  expect(screen.getByText("Победитель")).toBeInTheDocument();
  expect(count(".pk-pos-3 .pk-highlight")).toBe(2);
  expect(screen.queryByText("Пополнить")).toBeNull();
  advance(1700);
  expect(screen.queryByText("Я готов")).toBeNull();
  fireEvent.click(screen.getByText("Пополнить"));
  expect(send).toHaveBeenCalledWith({ move: "REBUY", amount: 90 });
});

it("keeps the result and explicit exit available with an empty wallet", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const send = vi.fn();
  render(draw({ ...outcome, rebuyMax: 0 }, send));
  advance(850); advance(1700);
  expect(screen.getByText("Победитель")).toBeInTheDocument();
  expect(screen.getByText(/На общем балансе/)).toBeInTheDocument();
  expect(screen.queryByText("Пополнить")).toBeNull();
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Выйти"));
  expect(send).toHaveBeenCalledWith({ move: "LEAVE" });
});

it("highlights only the local combination during play and never replays the flop on later streets", () => {
  const flop = { ...outcome, room: { ...outcome.room, live: true }, players: [base, { ...base, slot: 1, cards: [] }],
    awards: [], board: [38,21,11], turn: 1, deadline: 30000, combination: { rank: "Старшая карта", cards: [38] } };
  const { rerender } = render(draw(flop));
  for (const ms of [0,170,170,340,210,210,420]) advance(ms);
  expect(count(".pk-center .pk-highlight")).toBe(1);
  expect(count(".pk-pos-3 .bj-face")).toBe(0);
  const first = document.querySelector(".pk-center .bj-face");
  rerender(draw({ ...flop, board: [38,21,11,30] }));
  advance(0);
  expect(document.querySelector(".pk-center .bj-face")).toBe(first);
  expect(count(".pk-center .bj-face")).toBe(3);
  expect(count(".pk-center .bj-back")).toBe(4);
  advance(340);
  expect(count(".pk-center .bj-face")).toBe(4);
});
