import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blackjackApi, type Round, type State } from "./api";
import { GameTabs } from "./GameTabs";

vi.mock("./api", () => ({
  blackjackApi: { state: vi.fn(), deal: vi.fn(), move: vi.fn(), admin: vi.fn(), configure: vi.fn() },
}));

const base: State = {
  enabled: true,
  limits: {
    CTF: { enabled: true, min: 10, max: 100 },
    LAB: { enabled: true, min: 2, max: 10 },
    KT: { enabled: false, min: 2, max: 10 },
  },
  balances: { ctf: 25, labs: [{ slot: 1, label: "ЛР 1", current: 5, max: 10, accepted: true }], kts: [], examScore: null },
  pendingSpin: false, current: null, history: [],
};
const round: Round = {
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
  it("shows the notice before betting, validates amounts and reveals the dealer only after stand", async () => {
    vi.mocked(blackjackApi.state).mockResolvedValue(base);
    vi.mocked(blackjackApi.deal).mockResolvedValue({ ...base, current: round });
    vi.mocked(blackjackApi.move).mockResolvedValue({
      ...base, history: [{ ...round, dealer: [9, 6], dealerTotal: 17, turn: 1, actions: [], delta: 10,
        hands: [{ ...round.hands[0], outcome: "WIN" }] }],
    });
    const user = userEvent.setup();
    render(<GameTabs>Колесо</GameTabs>);
    expect(blackjackApi.state).not.toHaveBeenCalled();
    await user.click(screen.getByText("Блэкджек"));
    expect(await screen.findByText(/Преподаватель может настраивать вероятность/)).toBeInTheDocument();
    expect(screen.queryByRole("slider")).toBeNull();
    const amount = screen.getByLabelText("Размер ставки");
    fireEvent.change(amount, { target: { value: "11" } });
    expect(screen.getByText("Раздать карты")).toBeDisabled();
    fireEvent.change(amount, { target: { value: "10" } });
    await user.click(screen.getByText("Раздать карты"));
    expect(blackjackApi.deal).toHaveBeenCalledWith({ source: "CTF", slot: null, stake: 10, previousRoundId: null });
    expect(await screen.findByLabelText("Закрытая карта")).toBeInTheDocument();
    expect(screen.getByText("Разделить")).toBeDisabled();
    await user.click(screen.getByText("Хватит"));
    expect(blackjackApi.move).toHaveBeenCalledWith(round, "STAND");
    expect(await screen.findByText(/Итог по баллам · \+10/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Закрытая карта")).toBeNull();
  });

  it("restores an open table even after disabling new games", async () => {
    vi.mocked(blackjackApi.state).mockResolvedValue({ ...base, enabled: false, current: round });
    window.history.replaceState(null, "", "/#blackjack");
    render(<GameTabs>Колесо</GameTabs>);
    expect(await screen.findByText("Хватит")).toBeEnabled();
    expect(screen.queryByText("Раздать карты")).toBeNull();
  });

  it("saves dealer selection frequency independently of wheel settings", async () => {
    const settings = { enabled: true, dealerEdge: 0, limits: base.limits };
    vi.mocked(blackjackApi.admin).mockResolvedValue({ settings, history: [] });
    vi.mocked(blackjackApi.configure).mockResolvedValue({ settings: { ...settings, dealerEdge: 55 }, history: [] });
    const user = userEvent.setup();
    render(<GameTabs admin>Колесо</GameTabs>);
    await user.click(screen.getByText("Блэкджек"));
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "55" } });
    await user.click(screen.getByText("Сохранить настройки"));
    await waitFor(() => expect(blackjackApi.configure).toHaveBeenCalledWith({ ...settings, dealerEdge: 55 }));
    expect(await screen.findByText("Настройки сохранены")).toBeInTheDocument();
    expect(blackjackApi.state).not.toHaveBeenCalled();
  });
});
