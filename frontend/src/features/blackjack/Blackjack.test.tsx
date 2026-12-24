import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blackjackApi, type Round, type State } from "./api";
import { AdminGameTabs } from "./GameTabs";
import { ParticipantGames } from "@/features/lottery/ui/ParticipantGames";
import { History } from "./History";
import { dealSequence } from "./dealSequence";

vi.mock("./api", () => ({
  blackjackApi: { state: vi.fn(), deal: vi.fn(), move: vi.fn(), admin: vi.fn(), configure: vi.fn(),
    clearHistory: vi.fn(), clearAdminHistory: vi.fn(), transfer: vi.fn() },
}));

const base: State = {
  overflow: null,
  enabled: true,
  limits: {
    CTF: { enabled: true, min: 10, max: 100 },
    LAB: { enabled: true, min: 2, max: 10 },
    KT: { enabled: false, min: 2, max: 10 },
  },
  balances: { ctf: 25, labs: [{ slot: 1, label: "ЛР 1", current: 5, max: 10, accepted: true }], kts: [], examScore: null },
  pendingSpin: false, dealerAlwaysWins: false, current: null, lastRoundId: null, history: [],
};
const round: Round = {
  remaining: 0, transfers: [],
  id: "r", version: 0, source: "CTF", slot: null, stake: 10, dealer: [9], dealerTotal: 10,
  hands: [{ cards: [7, 10], total: 18, stake: 10, outcome: null }],
  turn: 0, actions: ["HIT", "STAND", "DOUBLE"], createdAt: new Date().toISOString(),
  deadline: new Date(Date.now() + 600000).toISOString(), delta: null,
};

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
});

describe("Блэкджек", () => {
  it("shows split outcomes, transfers and pending credit in the student's history", () => {
    const split: Round = {
      ...round, delta: 1, remaining: 2, dealerTotal: 19,
      hands: [{ ...round.hands[0], total: 20, outcome: "WIN" }, { ...round.hands[0], total: 19, outcome: "PUSH" }],
      transfers: [{ source: "KT", slot: 2, delta: 1 }],
      source: "LAB", slot: 1,
    };
    render(<History entries={[{ round: split }]} busy={false} onClear={vi.fn()} />);
    const table = within(screen.getByRole("table", { name: "История раздач" }));
    expect(table.getAllByRole("columnheader").map(h => h.textContent))
      .toEqual(["Дата", "Ставка", "Очки", "Баллы", "Исход", "Статус"]);
    expect(table.getByText("1 · Победа")).toBeInTheDocument();
    expect(table.getByText("2 · Ничья")).toBeInTheDocument();
    expect(table.getByText("КТ 2 · +1")).toBeInTheDocument();
    expect(table.getByText("К распределению")).toBeInTheDocument();
    expect(table.queryByText(/Преимущество/)).toBeNull();
  });

  it("keeps the hidden dealer score private and distinguishes applied rounds in admin history", () => {
    render(<History admin busy={false} onClear={vi.fn()} entries={[
      { student: "Иван Иванов", dealerEdge: 30, predetermined: false, round },
      { student: "Пётр", dealerEdge: 30, predetermined: true, round: {
        ...round, id: "done", delta: -10, dealerTotal: 21, hands: [{ ...round.hands[0], outcome: "LOSS" }],
      } },
    ]} />);
    expect(screen.getByText("Всего записей: 2")).toBeInTheDocument();
    const [, active, finished] = screen.getAllByRole("row");
    expect(active).toHaveTextContent("Иван Иванов");
    expect(active).toHaveTextContent("Дилер · —");
    expect(active).toHaveTextContent("В игре");
    expect(finished).toHaveTextContent("Проигрыш");
    expect(finished).toHaveTextContent("Применено");
  });

  it("resumes distribution without history and only offers a new deal after the last transfer", async () => {
    const lab = { source: "LAB" as const, slot: 2, amount: 1 };
    const kt = { source: "KT" as const, slot: 3, amount: 0.5 };
    const overflow = { id: "r", version: 2, source: "LAB" as const, slot: 1, remaining: 1.5, targets: [lab] };
    const balances = { ...base.balances, labs: [
      { slot: 1, label: "ЛР 1", current: 10, max: 10, accepted: true },
      { slot: 2, label: "ЛР 2", current: 11, max: 12, accepted: true },
    ], kts: [{ slot: 3, label: "КТ 3", current: 6, max: 10, selectableForAdd: true }] };
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...base, balances, overflow });
    vi.mocked(blackjackApi.transfer).mockResolvedValueOnce({ ...base, balances,
      overflow: { ...overflow, remaining: 0.5, version: 3, targets: [kt, { source: "CTF", slot: null, amount: 1 }] },
    }).mockResolvedValueOnce(base);
    const user = userEvent.setup();
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    await user.click(screen.getByText("Блэкджек"));
    expect(await screen.findByRole("dialog", { name: /Выберите цель/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ЛР 1.*Уже максимум/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(blackjackApi.transfer).not.toHaveBeenCalled();
    expect(screen.queryByText("Раздать карты")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Выбрать цель" }));
    await user.click(screen.getByRole("button", { name: /ЛР 2.*11 \/ 12.*Станет: 12 \/ 12.*остаток 0,5/ }));
    expect(blackjackApi.transfer).toHaveBeenCalledWith(overflow, lab);
    expect(await screen.findByRole("button", { name: /Зачислить остаток в CTF.*Станет: 26/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /КТ 3.*Станет: 6,5/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("Раздать карты")).toBeEnabled();
  });

  it("shows the notice before betting, validates amounts and reveals the dealer only after stand", async () => {
    vi.mocked(blackjackApi.state).mockResolvedValue(base);
    vi.mocked(blackjackApi.deal).mockResolvedValue({ ...base, current: round });
    vi.mocked(blackjackApi.move).mockResolvedValue({
      ...base, history: [{ ...round, dealer: [9, 6], dealerTotal: 17, turn: 1, actions: [], delta: 10,
        hands: [{ ...round.hands[0], outcome: "WIN" }] }],
    });
    const user = userEvent.setup();
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    expect(blackjackApi.state).not.toHaveBeenCalled();
    await user.click(screen.getByText("Блэкджек"));
    expect(await screen.findByText(/Вероятность выигрыша настраивается преподавателем/)).toBeInTheDocument();
    expect(screen.queryByRole("slider")).toBeNull();
    const amount = screen.getByLabelText("Размер ставки");
    fireEvent.change(amount, { target: { value: "11" } });
    expect(screen.getByText("Раздать карты")).toBeDisabled();
    fireEvent.change(amount, { target: { value: "10" } });
    await user.click(screen.getByText("Раздать карты"));
    expect(blackjackApi.deal).toHaveBeenCalledWith({ source: "CTF", slot: null, stake: 10, previousRoundId: null, expectedDealerAlwaysWins: false });
    const back = await screen.findByLabelText("Закрытая карта", {}, { timeout: 2000 });
    await waitFor(() => expect(screen.getByText("Хватит")).toBeEnabled());
    expect(screen.getByLabelText("Закрытая карта")).toBe(back);
    expect(screen.getByText("Разделить")).toBeDisabled();
    await user.click(screen.getByText("Хватит"));
    expect(blackjackApi.move).toHaveBeenCalledWith(round, "STAND");
    expect(await screen.findByText(/Итог по баллам · \+10/)).toBeInTheDocument();
    expect(back).toContainElement(screen.getByLabelText("Семёрка пик"));
    expect(screen.queryByLabelText("Закрытая карта")).toBeNull();
  });

  it("does not show last game's cards or skip the hole card when the dealer has blackjack", async () => {
    const natural: Round = { ...round, delta: -10, dealer: [9, 13], dealerTotal: 21, turn: 1, actions: [],
      hands: [{ ...round.hands[0], outcome: "LOSS" }] };
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...base, history: [{ ...natural, id: "last" }] });
    vi.mocked(blackjackApi.deal).mockResolvedValue({ ...base, history: [natural] });
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#blackjack");
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    const deal = await screen.findByText("Раздать карты");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    await user.click(deal);
    expect(await screen.findByLabelText("Закрытая карта", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByLabelText("Туз червей")).toBeNull();
    expect(screen.queryByText(/Итог по баллам/)).toBeNull();
    expect(await screen.findByLabelText("Туз червей")).toBeInTheDocument();
    expect(await screen.findByText(/Итог по баллам · -10/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Закрытая карта")).toBeNull();
  });

  it("shows each dealer draw after the flip and never reveals a live hole card", () => {
    const result = { ...round, delta: 10, dealer: [9, 2, 1, 12], dealerTotal: 25 };
    expect(dealSequence(round, result, false).map(f => [f.dealerCount, f.faceDown]))
      .toEqual([[2, false], [3, false], [4, false]]);
    expect(dealSequence(null, round, false).map(f => [f.playerCounts[0], f.dealerCount, f.faceDown]))
      .toEqual([[1, 0, false], [1, 1, false], [2, 1, false], [2, 2, true]]);
    expect(dealSequence(null, result, true)[0].faceDown).toBe(true);
    expect(dealSequence(round, result, true)).toEqual([]);
  });

  it("deals in one click at maximum advantage and still validates the stake", async () => {
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...base, dealerAlwaysWins: true });
    vi.mocked(blackjackApi.deal).mockResolvedValue({ ...base, dealerAlwaysWins: true, current: round });
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#blackjack");
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    const deal = await screen.findByText("Раздать карты");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(/Вероятность выигрыша настраивается преподавателем/))
      .toHaveTextContent("может быть близка к нулю или равна нулю");
    expect(screen.queryByText(/Шанс победы или ничьей/)).toBeNull();
    expect(deal).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Размер ставки"), { target: { value: "11" } });
    expect(deal).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Размер ставки"), { target: { value: "12" } });
    expect(deal).toBeEnabled();
    await user.click(deal);
    expect(blackjackApi.deal).toHaveBeenCalledTimes(1);
    expect(blackjackApi.deal).toHaveBeenCalledWith(expect.objectContaining({ expectedDealerAlwaysWins: true, stake: 12 }));
  });

  it("restores an open table even after disabling new games", async () => {
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...base, enabled: false, current: round });
    window.history.replaceState(null, "", "/#blackjack");
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    expect(await screen.findByText("Хватит")).toBeEnabled();
    expect(screen.queryByText("Раздать карты")).toBeNull();
  });

  it("can cancel clearing and start another round after clearing the student's list", async () => {
    const cleared = { ...base, lastRoundId: round.id };
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...cleared, history: [{ ...round, delta: 0 }] });
    vi.mocked(blackjackApi.clearHistory).mockResolvedValue(cleared);
    vi.mocked(blackjackApi.deal).mockResolvedValue({ ...base, current: { ...round, id: "next" } });
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#blackjack");
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    const clear = await screen.findByRole("button", { name: "Очистить историю" });
    await user.click(clear);
    await user.click(screen.getByRole("button", { name: "Отмена" }));
    expect(blackjackApi.clearHistory).not.toHaveBeenCalled();
    await user.click(clear);
    await user.click(screen.getByRole("button", { name: "Очистить" }));
    expect(await screen.findByText("Раздач пока нет")).toBeInTheDocument();
    expect(clear).toBeDisabled();
    expect(blackjackApi.clearHistory).toHaveBeenCalledTimes(1);
    expect(blackjackApi.clearAdminHistory).not.toHaveBeenCalled();
    await user.click(screen.getByText("Раздать карты"));
    expect(blackjackApi.deal).toHaveBeenCalledWith(expect.objectContaining({ previousRoundId: round.id }));
  });

  it("keeps active hands and unsaved admin settings when clearing, including after a retry", async () => {
    const settings = { enabled: true, dealerEdge: 0, limits: base.limits };
    const active = { round, student: "Игрок", dealerEdge: 0 };
    vi.mocked(blackjackApi.admin).mockResolvedValue({ settings, history: [
      active, { round: { ...round, id: "old", delta: -10 }, student: "Студент", dealerEdge: 0 },
    ] });
    vi.mocked(blackjackApi.clearAdminHistory).mockRejectedValueOnce(new Error("Ошибка сети"))
      .mockResolvedValueOnce({ settings, history: [active] });
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#blackjack");
    render(<AdminGameTabs>Колесо</AdminGameTabs>, { wrapper: MemoryRouter });
    const slider = await screen.findByRole("slider");
    fireEvent.change(slider, { target: { value: "37" } });
    const clear = screen.getByRole("button", { name: "Очистить историю" });
    await user.click(clear);
    await user.click(screen.getByRole("button", { name: "Очистить" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сети");
    expect(screen.getByText("Студент", { selector: "td" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Очистить" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText("Студент", { selector: "td" })).toBeNull();
    expect(screen.getByText("Игрок")).toBeInTheDocument();
    expect(slider).toHaveValue("37");
    expect(clear).toBeDisabled();
    expect(blackjackApi.clearHistory).not.toHaveBeenCalled();
  });

  it("filters admin rounds without overwriting unsaved settings and warns about clearing all groups", async () => {
    const user = userEvent.setup();
    const players = [{ id: "s", name: "Пётр", groupId: "g", groupName: "Группа А" }];
    const data = {
      settings: { enabled: true, dealerEdge: 10, limits: base.limits },
      historyInfo: { players, total: 1, pageSize: 100 },
      history: [{ student: "Пётр", studentId: "s", dealerEdge: 10, round: { ...round, delta: 0 } }],
    };
    vi.mocked(blackjackApi.admin).mockResolvedValue(data);
    window.history.replaceState(null, "", "/#blackjack");
    render(<AdminGameTabs>Колесо</AdminGameTabs>, { wrapper: MemoryRouter });
    const slider = await screen.findByRole("slider");
    fireEvent.change(slider, { target: { value: "42" } });
    expect(screen.getByRole("option", { name: "Пётр · Группа А" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Пётр Группа А" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Найти студента" }));
    await user.click(screen.getByRole("button", { name: "Пётр Группа А" }));
    expect(blackjackApi.admin).toHaveBeenLastCalledWith("?studentId=s");
    expect(slider).toHaveValue("42");
    await user.click(screen.getByRole("button", { name: "Очистить историю" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("все группы и страницы");
    await user.click(screen.getByRole("button", { name: "Отмена" }));
    vi.mocked(blackjackApi.admin).mockResolvedValueOnce({
      ...data, history: [], historyInfo: { ...data.historyInfo, total: 0 },
    });
    await user.selectOptions(screen.getByLabelText("Источник ставки"), "KT");
    expect(await screen.findByText("По выбранным фильтрам раздач нет.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Сбросить фильтры" }));
    expect(screen.getByRole("table")).toHaveTextContent("Группа А");
  });

  it("saves dealer selection frequency independently of wheel settings", async () => {
    const settings = { enabled: true, dealerEdge: 0, limits: base.limits };
    vi.mocked(blackjackApi.admin).mockResolvedValue({ settings, history: [
      { round, dealerEdge: 40, predetermined: false },
      { round: { ...round, id: "fixed" }, dealerEdge: 40, predetermined: true },
      { round: { ...round, id: "old" }, dealerEdge: 40, predetermined: null },
    ] });
    vi.mocked(blackjackApi.configure).mockResolvedValue({ settings: { ...settings, dealerEdge: 55 }, history: [] });
    const user = userEvent.setup();
    render(<AdminGameTabs>Колесо</AdminGameTabs>, { wrapper: MemoryRouter });
    await user.click(screen.getByText("Блэкджек"));
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "55" } });
    expect(screen.getByText(/Победа дилера предрешена/)).toHaveTextContent("55% · Случайная раздача — 45%");
    expect(screen.getByText(/Предрешённых —/)).toHaveTextContent("Предрешённых — 1 · Случайных — 1 · Тип не записан — 1");
    await user.click(screen.getByText("Сохранить настройки"));
    await waitFor(() => expect(blackjackApi.configure).toHaveBeenCalledWith({ ...settings, dealerEdge: 55 }));
    expect(await screen.findByText("Настройки сохранены")).toBeInTheDocument();
    expect(blackjackApi.state).not.toHaveBeenCalled();
  });

  it("recovers from an initial load error via retry and handles empty deal response safely", async () => {
    vi.mocked(blackjackApi.state)
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce(base);
    vi.mocked(blackjackApi.deal).mockResolvedValue(base);
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/#blackjack");
    render(<ParticipantGames>Колесо</ParticipantGames>, { wrapper: BrowserRouter });
    expect(await screen.findByRole("alert")).toHaveTextContent("Сеть недоступна");
    await user.click(screen.getByRole("button", { name: "Повторить" }));
    const deal = await screen.findByText("Раздать карты");
    await user.click(deal);
    expect(blackjackApi.deal).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Раздать карты")).toBeEnabled();
  });
});
