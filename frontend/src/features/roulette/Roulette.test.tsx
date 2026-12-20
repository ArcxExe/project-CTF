import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playWinFanfare } from "@/features/lottery/lib/casinoAudio";
import { rouletteApi, type SpinView, type State } from "./api";
import RoulettePage from "./RoulettePage";
import { SpinHistory } from "./SpinHistory";

vi.mock("./api", () => ({
  rouletteApi: {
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
  it("shows transfers and remaining credit in spin history", () => {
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
    render(<SpinHistory history={[spin]} />);
    const table = within(screen.getByRole("table", { name: "История спинов" }));
    expect(table.getByText("+2")).toBeInTheDocument();
    expect(table.getByText("КТ 1 · +2")).toBeInTheDocument();
    expect(table.getByText("Остаток · 3 (к распределению)")).toBeInTheDocument();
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
    fireEvent.change(screen.getByLabelText("Номинал одной фишки"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Красное" }));
    fireEvent.click(screen.getByRole("button", { name: /Крутить/ }));
    await act(async () => { await Promise.resolve(); });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(playWinFanfare).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(6000);
    });

    expect(screen.getByRole("dialog", { name: /Выберите цель/ })).toBeInTheDocument();
    expect(playWinFanfare).toHaveBeenCalledWith(false);
  });
});
