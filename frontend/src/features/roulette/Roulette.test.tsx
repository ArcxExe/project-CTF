import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playWinFanfare, startRouletteBallSound } from "@/features/lottery/lib/casinoAudio";
import { rouletteApi, type SpinView, type State } from "./api";
import RouletteAdmin from "./RouletteAdmin";
import RoulettePage from "./RoulettePage";
import { RouletteLink } from "./RouletteLink";
import { SpinHistory } from "./SpinHistory";

vi.mock("./api", () => ({
  rouletteApi: {
    access: vi.fn(),
    state: vi.fn(),
    spin: vi.fn(),
    transfer: vi.fn(),
    clearHistory: vi.fn(),
    admin: vi.fn(),
    clearAdminHistory: vi.fn(),
    configure: vi.fn(),
  },
}));

vi.mock("@/features/lottery/lib/casinoAudio", () => ({
  playWinFanfare: vi.fn(),
  playLoseSound: vi.fn(),
  startRouletteBallSound: vi.fn(() => vi.fn()),
}));

const base: State = {
  enabled: true,
  limits: {
    CTF: { enabled: true, min: 10, max: 100 },
    LAB: { enabled: true, min: 1, max: 10 },
    KT: { enabled: true, min: 1, max: 10 },
  },
  balances: {
    ctf: 20,
    labs: [
      { slot: 1, label: "ЛР 1", current: 10, max: 10, accepted: true },
      { slot: 2, label: "ЛР 2", current: 8, max: 10, accepted: true },
    ],
    kts: [{ slot: 1, label: "КТ 1", current: 7, max: 10, selectableForAdd: true }],
    examScore: null,
  },
  pendingSpin: false,
  houseEdge: 0,
  history: [],
  overflow: null,
};

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Рулетка", () => {
  it("allows only payout for a disabled table with an outstanding reward", async () => {
    const target = { source: "CTF" as const, slot: null, amount: 3 };
    const overflow = { id: "s1", version: 0, source: "LAB" as const, slot: 1, remaining: 3, targets: [target] };
    vi.mocked(rouletteApi.state).mockResolvedValueOnce({ ...base, enabled: false, overflow });
    vi.mocked(rouletteApi.transfer).mockResolvedValueOnce({ ...base, enabled: false });
    render(<MemoryRouter initialEntries={["/participant/roulette"]}>
      <Routes>
        <Route path="/participant/roulette" element={<RoulettePage />} />
        <Route path="/participant/lottery" element={<div>Меню игр</div>} />
      </Routes>
    </MemoryRouter>);
    const payout = await screen.findByRole("button", { name: /Зачислить остаток в CTF/ });
    expect(screen.queryByText(/Крутить/)).toBeNull();
    fireEvent.click(payout);
    expect(await screen.findByText("Меню игр")).toBeVisible();
    expect(rouletteApi.transfer).toHaveBeenCalledWith(overflow, target);
    expect(rouletteApi.spin).not.toHaveBeenCalled();
  });

  it("does not finish an animation after the student leaves the game", async () => {
    vi.useFakeTimers();
    vi.mocked(rouletteApi.state).mockResolvedValueOnce(base);
    vi.mocked(rouletteApi.spin).mockResolvedValueOnce({
      ...base, history: [{ pocket: "7", totalDelta: 10 } as SpinView],
    });
    const view = render(<MemoryRouter><RoulettePage /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Красное" }));
    fireEvent.click(screen.getByRole("button", { name: /Крутить/ }));
    await act(async () => { await Promise.resolve(); });
    expect(rouletteApi.spin).toHaveBeenCalledOnce();
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(playWinFanfare).not.toHaveBeenCalled();
  });

  it("links the student lobby to the enabled roulette table", async () => {
    vi.mocked(rouletteApi.access).mockResolvedValueOnce({ enabled: true, pending: false });
    render(<MemoryRouter><RouletteLink /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: "Рулетка" })).toHaveAttribute("href", "/participant/roulette");
    expect(rouletteApi.state).not.toHaveBeenCalled();
  });

  it("refreshes the card on focus and distinguishes pending payouts from a closed table", async () => {
    vi.mocked(rouletteApi.access)
      .mockResolvedValueOnce({ enabled: true, pending: false })
      .mockResolvedValueOnce({ enabled: false, pending: true })
      .mockResolvedValueOnce({ enabled: false, pending: false });
    render(<MemoryRouter><RouletteLink /></MemoryRouter>);
    await screen.findByText("Рулетка");
    fireEvent.focus(window);
    expect(await screen.findByText("Забрать выигрыш рулетки")).toBeVisible();
    await act(async () => { fireEvent.focus(window); });
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("does not carry two 5-point lab bets over to a CTF source with a 10-point minimum", async () => {
    vi.mocked(rouletteApi.state).mockResolvedValueOnce(base);
    render(<MemoryRouter><RoulettePage /></MemoryRouter>);
    const select = await screen.findByLabelText("Источник баллов");
    fireEvent.change(select, { target: { value: "LAB:1" } });
    fireEvent.change(screen.getByLabelText("Номинал фишки"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Красное" }));
    fireEvent.click(screen.getByRole("button", { name: "Чёрное" }));
    expect(screen.getByRole("button", { name: /Крутить · 10/ })).toBeEnabled();
    fireEvent.change(select, { target: { value: "CTF:" } });
    expect(screen.getByRole("button", { name: /Крутить/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "RED · 5" })).toBeNull();
  });

  it("does not allow placing chips while a wheel result is pending", async () => {
    vi.mocked(rouletteApi.state).mockResolvedValueOnce({ ...base, pendingSpin: true });
    render(<MemoryRouter><RoulettePage /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "Красное" })).toBeDisabled();
  });

  it("shows bet breakdown, pocket color, outcome badges, transfers and summary in spin history", () => {
    const spin: SpinView = {
      id: "s1",
      source: "LAB",
      slot: 1,
      totalStake: 5,
      pocket: "7",
      bets: [{ type: "RED", pocket: null, stake: 5, won: true, delta: 5 }],
      totalDelta: 2,
      remaining: 3,
      transfers: [{ source: "KT", slot: 1, delta: 2 }],
      createdAt: new Date().toISOString(),
    };
    const push: SpinView = {
      id: "s2",
      source: "CTF",
      slot: null,
      totalStake: 20,
      pocket: "31",
      bets: [
        { type: "EVEN", pocket: null, stake: 10, won: false, delta: -10 },
        { type: "BLACK", pocket: null, stake: 10, won: true, delta: 10 },
      ],
      totalDelta: 0,
      remaining: 0,
      transfers: [],
      createdAt: new Date().toISOString(),
    };
    render(<SpinHistory history={[spin, push]} />);
    const table = within(screen.getByRole("table", { name: "История спинов" }));
    expect(table.getAllByRole("columnheader").map(h => h.textContent))
      .toEqual(["Дата", "Ставка", "Карман", "Позиции и расчёт", "Баллы", "Исход", "Статус"]);
    expect(table.getByText("красное")).toBeInTheDocument();
    expect(table.getByText("чёрное")).toBeInTheDocument();
    expect(table.getByText("Красное")).toBeInTheDocument();
    expect(table.getByText("Чёт")).toBeInTheDocument();
    expect(table.getByText("Чёрное")).toBeInTheDocument();
    expect(table.getByText("-10")).toBeInTheDocument();
    expect(table.getByText("+10")).toBeInTheDocument();
    expect(table.getByText("+2")).toBeInTheDocument();
    expect(table.getByText("КТ 1 · +2")).toBeInTheDocument();
    expect(table.getByText("Остаток · 3")).toBeInTheDocument();
    expect(table.getByText("Победа")).toBeInTheDocument();
    expect(table.getByText("В ноль")).toHaveClass("rl-badge-neutral");
    expect(table.getByText("К распределению")).toBeInTheDocument();
    expect(table.getByText("Готово")).toBeInTheDocument();
    expect(table.getByText("0")).not.toHaveClass("text-success");
    expect(screen.getByText("В плюсе 1 · В минусе 0 · В ноль 1")).toBeInTheDocument();
    expect(screen.getByText("Сыграло ставок: 2 из 3 (67%)")).toBeInTheDocument();
  });

  it("opens overflow picker, blocks spinning, and distributes LAB -> KT/CTF", async () => {
    const lab2 = { source: "LAB" as const, slot: 2, amount: 2 };
    const kt1 = { source: "KT" as const, slot: 1, amount: 3 };
    const overflow = { id: "s1", version: 0, source: "LAB" as const, slot: 1, remaining: 5, targets: [lab2] };
    const afterLab2: State = {
      ...base,
      balances: {
        ...base.balances,
        labs: [
          { slot: 1, label: "ЛР 1", current: 10, max: 10, accepted: true },
          { slot: 2, label: "ЛР 2", current: 10, max: 10, accepted: true },
        ],
      },
      overflow: { ...overflow, version: 1, remaining: 3, targets: [kt1, { source: "CTF", slot: null, amount: 3 }] },
    };
    vi.mocked(rouletteApi.state).mockResolvedValue({ ...base, overflow });
    vi.mocked(rouletteApi.transfer)
      .mockResolvedValueOnce(afterLab2)
      .mockResolvedValueOnce(base);

    const user = userEvent.setup();
    render(<MemoryRouter><RoulettePage /></MemoryRouter>);

    expect(await screen.findByRole("dialog", { name: /Выберите цель/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ЛР 1.*Уже максимум/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /Крутить/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Красное" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Выбрать цель" }));
    await user.click(screen.getByRole("button", { name: /ЛР 2.*8 \/ 10.*Станет: 10 \/ 10.*остаток 3/ }));
    expect(rouletteApi.transfer).toHaveBeenCalledWith(overflow, lab2);

    expect(await screen.findByRole("button", { name: /Зачислить остаток в CTF.*Станет: 23/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /КТ 1.*Станет: 10/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Красное" })).toBeEnabled();
  });

  it("opens overflow picker and plays win fanfare after wheel settles even when totalDelta is 0", async () => {
    vi.useFakeTimers();
    const overflow = {
      id: "s2",
      version: 0,
      source: "LAB" as const,
      slot: 1,
      remaining: 5,
      targets: [{ source: "LAB" as const, slot: 2, amount: 2 }],
    };
    const nextState: State = {
      ...base,
      history: [{
        id: "s2",
        source: "LAB",
        slot: 1,
        totalStake: 5,
        pocket: "7",
        bets: [{ type: "RED", pocket: null, stake: 5, won: true, delta: 5 }],
        totalDelta: 0,
        remaining: 5,
        transfers: [],
        createdAt: new Date().toISOString(),
      }],
      overflow,
    };
    vi.mocked(rouletteApi.state).mockResolvedValue(base);
    vi.mocked(rouletteApi.spin).mockResolvedValue(nextState);

    render(<MemoryRouter><RoulettePage /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });

    const select = screen.getByLabelText("Источник баллов");
    fireEvent.change(select, { target: { value: "LAB:1" } });
    fireEvent.change(screen.getByLabelText("Номинал фишки"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Красное" }));
    fireEvent.click(screen.getByRole("button", { name: /Крутить/ }));
    await act(async () => { await Promise.resolve(); });

    expect(startRouletteBallSound).toHaveBeenCalledWith(5500, 0.58, 0.8);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(playWinFanfare).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    expect(screen.getByRole("dialog", { name: /Выберите цель/ })).toBeInTheDocument();
    expect(playWinFanfare).toHaveBeenCalledWith(false);
  });

  it("rescales placed bets when denomination changes without requiring a reset", async () => {
    vi.mocked(rouletteApi.state).mockResolvedValue(base);
    render(<MemoryRouter><RoulettePage /></MemoryRouter>);

    const select = await screen.findByLabelText("Источник баллов");
    fireEvent.change(select, { target: { value: "LAB:1" } });

    const chipInput = screen.getByLabelText("Номинал фишки");
    fireEvent.change(chipInput, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Красное" }));
    expect(screen.getByRole("button", { name: /Крутить · 5/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "RED · 5" })).toBeInTheDocument();

    // Increasing past the remaining budget (5) updates the placed bet up to the spin cap (10).
    expect(chipInput).toHaveAttribute("max", "10");
    fireEvent.change(chipInput, { target: { value: "8" } });
    expect(screen.getByRole("button", { name: /Крутить · 8/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "RED · 8" })).toBeInTheDocument();

    // Adding a second bet that would exceed the cap shows the cap message.
    fireEvent.click(screen.getByRole("button", { name: "Чёрное" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Сумма ставок не больше 10 за спин.");

    // Lowering the denomination updates the placed bet and allows adding a second bet.
    fireEvent.change(chipInput, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Чёрное" }));
    expect(screen.getByRole("button", { name: /Крутить · 6/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "RED · 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "BLACK · 3" })).toBeInTheDocument();

    // With 2 bets placed and cap 10, max per chip is 5. Empty or over-limit values keep existing bets.
    expect(chipInput).toHaveAttribute("max", "5");
    fireEvent.change(chipInput, { target: { value: "" } });
    expect(screen.getByRole("button", { name: /Крутить · 6/ })).toBeEnabled();
    fireEvent.change(chipInput, { target: { value: "6" } });
    expect(screen.getByRole("button", { name: /Крутить · 6/ })).toBeEnabled();
    expect(screen.getByText("Номинал вне лимита или баланса.")).toBeInTheDocument();

    // Setting a valid denomination updates all placed bets together.
    fireEvent.change(chipInput, { target: { value: "4" } });
    expect(screen.getByRole("button", { name: /Крутить · 8/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "RED · 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "BLACK · 4" })).toBeInTheDocument();
    expect(screen.queryByText("Номинал вне лимита или баланса.")).toBeNull();
  });

  it("renders admin history filters and passes search/sort query params to rouletteApi.admin", async () => {
    const spin: SpinView = {
      id: "s1",
      source: "LAB",
      slot: 1,
      totalStake: 5,
      pocket: "7",
      bets: [{ type: "RED", pocket: null, stake: 5, won: true, delta: 5 }],
      totalDelta: 0,
      remaining: 5,
      transfers: [],
      createdAt: "2026-12-20T12:00:00Z",
    };
    const adminResponse = {
      settings: { enabled: true, houseEdge: 20, limits: base.limits },
      history: [{ studentId: "st-1", student: "Иван Иванов", houseEdge: 20, rigged: false, spin }],
      historyInfo: {
        total: 1,
        pageSize: 100,
        players: [{ id: "st-1", name: "Иван Иванов", groupId: "g-1", groupName: "3-104" }],
      },
    };
    vi.mocked(rouletteApi.admin).mockResolvedValue(adminResponse);

    const user = userEvent.setup();
    render(<MemoryRouter><RouletteAdmin /></MemoryRouter>);

    const table = within(await screen.findByRole("table", { name: "История спинов студентов" }));
    expect(table.getAllByRole("columnheader").map(h => h.textContent))
      .toEqual(["Время", "Студент", "Ставка", "Выпало", "Баллы", "Исход", "Статус"]);
    expect(table.getByText("Иван Иванов")).toBeInTheDocument();
    expect(table.getByText("3-104")).toBeInTheDocument();
    expect(table.getByText("Победа")).toBeInTheDocument();
    expect(table.getByText("К распределению")).toBeInTheDocument();
    expect(table.getByText("Остаток · 5")).toBeInTheDocument();

    expect(screen.getByText("Показано 1–1 из 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Фильтр по группе")).toBeInTheDocument();
    expect(screen.getByLabelText("Фильтр по студенту")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Источник ставки"), "LAB");
    expect(rouletteApi.admin).toHaveBeenLastCalledWith("?source=LAB");

    await user.selectOptions(screen.getByLabelText("Сортировка истории"), "oldest");
    expect(rouletteApi.admin).toHaveBeenLastCalledWith("?source=LAB&oldest=true");
  });
});
