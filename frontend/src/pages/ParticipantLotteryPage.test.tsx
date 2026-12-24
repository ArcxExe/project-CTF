import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { poker } from "@/features/poker/api";
import { drop } from "@/features/drop/api";
import { rouletteApi } from "@/features/roulette/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantLotteryPage } from "./ParticipantLotteryPage";
import { lotteryApi } from "@/shared/api/services/lottery";
import type { StudentLotteryState } from "@/shared/types/lottery";

vi.mock("@/shared/api/services/lottery", () => ({
  lotteryApi: {
    getStudentState: vi.fn(),
    spin: vi.fn(),
    applyTarget: vi.fn(),
  },
}));

const baseState: StudentLotteryState = {
  config: {
    enabled: true,
    title: "Додеп",
    description: "Поставьте баллы и крутите колесо",
    acceptCtf: true,
    minBetCtf: 10,
    acceptLab: true,
    minBetLab: 2,
    acceptKt: true,
    minBetKt: 2,
  },
  rewards: [
    {
      id: "r1",
      label: "+5 к ЛР",
      rewardType: "ADD_LAB",
      rewardValue: 5,
      weight: 50,
      probabilityPercent: 50,
      color: "#3b82f6",
      sortOrder: 0,
      active: true,
    },
    {
      id: "r2",
      label: "−2 к ЛР",
      rewardType: "SUB_LAB",
      rewardValue: 2,
      weight: 50,
      probabilityPercent: 50,
      color: "#ef4444",
      sortOrder: 1,
      active: true,
    },
  ],
  balances: {
    ctf: 15,
    labs: [
      { slot: 1, label: "ЛР 1", current: 8, max: 10, accepted: true },
      { slot: 2, label: "ЛР 2", current: 0, max: 12, accepted: false },
    ],
    kts: [
      { slot: 1, label: "КТ 1", current: 18, max: 25, selectableForAdd: true },
      { slot: 2, label: "КТ 2", current: 0, max: 0, selectableForAdd: false },
    ],
    examScore: null,
  },
  pendingSpin: null,
  history: [],
  serverNow: new Date().toISOString(),
};

function renderPage(hash = "#wheel") {
  return render(
    <MemoryRouter initialEntries={["/participant/lottery" + hash]}>
      <ParticipantLotteryPage />
    </MemoryRouter>,
  );
}

describe("ParticipantLotteryPage", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("opens the lobby first and returns there from the wheel", async () => {
    const user = userEvent.setup();
    vi.mocked(lotteryApi.getStudentState).mockResolvedValue(baseState);
    vi.spyOn(poker, "access").mockResolvedValue({ enabled: true, seated: false, balance: 0 });
    vi.spyOn(drop, "access").mockResolvedValue({ enabled: true, pending: false });
    vi.spyOn(rouletteApi, "access").mockResolvedValue({ enabled: true, pending: false });
    renderPage("");
    expect(screen.getByText("CTF Platform")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Додеп" })).toBeVisible();
    expect(await screen.findByRole("link", { name: "Покер" })).toHaveAttribute("href", "/participant/poker");
    expect(await screen.findByRole("link", { name: "Кейсы" })).toHaveAttribute("href", "/participant/drop");
    for (const [name, hash] of [["Блэкджек", "blackjack"], ["Ракета", "crash"], ["Слоты", "slots"]]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", "/participant/lottery#" + hash);
    }
    expect(lotteryApi.getStudentState).not.toHaveBeenCalled();
    await user.click(screen.getByRole("link", { name: "Колесо фортуны" }));
    expect(await screen.findByRole("button", { name: /Крутить колесо/i })).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Додеп" }));
    expect(screen.getByRole("navigation", { name: "Игры" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Крутить колесо/i })).toBeNull();
  });

  it("shows disabled banner and blocks spinning when wheel is disabled", async () => {
    vi.mocked(lotteryApi.getStudentState).mockResolvedValue({
      ...baseState,
      config: { ...baseState.config, enabled: false },
    });

    renderPage();
    expect(
      await screen.findByText(/Лотерейное колесо сейчас отключено преподавателем/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Крутить колесо/i })).toBeDisabled();
  });

  it("disables 0-point lab on SUB_LAB target selection and applies ADD_LAB capped at max", async () => {
    const user = userEvent.setup();
    vi.mocked(lotteryApi.getStudentState).mockResolvedValue({
      ...baseState,
      pendingSpin: {
        id: "p1",
        studentId: "st-1",
        studentName: "Студент",
        groupName: "ГР-1",
        stakeSource: "CTF",
        stakeSlot: null,
        stakeAmount: 10,
        stakeMultiplier: 1,
        rewardId: "r2",
        rewardLabel: "−2 к ЛР",
        rewardType: "SUB_LAB",
        rewardValue: 2,
        rewardColor: "#ef4444",
        status: "PENDING_TARGET",
        targetSlot: null,
        appliedDelta: null,
        previousValue: null,
        newValue: null,
        remainingValue: 2,
        allocations: [],
        targetDeadlineAt: new Date(Date.now() + 300000).toISOString(),
        autoApplied: false,
        createdAt: new Date().toISOString(),
        appliedAt: null,
      },
    });
    vi.mocked(lotteryApi.applyTarget).mockResolvedValue({
      spin: {
        id: "p1",
        studentId: "st-1",
        studentName: "Студент",
        groupName: "ГР-1",
        stakeSource: "CTF",
        stakeSlot: null,
        stakeAmount: 10,
        stakeMultiplier: 1,
        rewardId: "r2",
        rewardLabel: "−2 к ЛР",
        rewardType: "SUB_LAB",
        rewardValue: 2,
        rewardColor: "#ef4444",
        status: "APPLIED",
        targetSlot: 1,
        appliedDelta: -2,
        previousValue: 8,
        newValue: 6,
        remainingValue: 0,
        allocations: [{ slot: 1, delta: -2, previousValue: 8, newValue: 6 }],
        targetDeadlineAt: null,
        autoApplied: false,
        createdAt: new Date().toISOString(),
        appliedAt: new Date().toISOString(),
      },
      rewardIndex: -1,
      state: baseState,
    });

    renderPage();

    expect(await screen.findByText(/Выберите цель: −2 к ЛР/i)).toBeInTheDocument();
    const lab2Btn = screen.getByRole("button", { name: /ЛР 2/i });
    expect(lab2Btn).toBeDisabled();

    const lab1Btn = screen.getByRole("button", { name: /ЛР 1/i });
    expect(lab1Btn).not.toBeDisabled();
    await user.click(lab1Btn);

    await waitFor(() => {
      expect(lotteryApi.applyTarget).toHaveBeenCalledWith("p1", 1);
    });
  });

  it("toggles sound mute button and shows fireworks on win or red overlay on loss", async () => {
    const user = userEvent.setup();
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    try {
      const winSpin = {
        id: "w1",
        studentId: "st-1",
        studentName: "Студент",
        groupName: "ГР-1",
        stakeSource: "CTF" as const,
        stakeSlot: null,
        stakeAmount: 10,
        stakeMultiplier: 1,
        rewardId: "r1",
        rewardLabel: "+5 баллов CTF",
        rewardType: "ADD_CTF" as const,
        rewardValue: 5,
        rewardColor: "#10b981",
        status: "APPLIED" as const,
        targetSlot: null,
        appliedDelta: 5,
        previousValue: 15,
        newValue: 10,
        remainingValue: 0,
        allocations: [],
        targetDeadlineAt: null,
        autoApplied: false,
        createdAt: new Date().toISOString(),
        appliedAt: new Date().toISOString(),
      };
      const loseSpin = {
        ...winSpin,
        id: "l1",
        rewardLabel: "−3 балла CTF",
        rewardType: "SUB_CTF" as const,
        rewardValue: 3,
        rewardColor: "#ef4444",
        appliedDelta: -3,
      };

      vi.mocked(lotteryApi.getStudentState).mockResolvedValue(baseState);
      vi.mocked(lotteryApi.spin)
        .mockResolvedValueOnce({
          spin: winSpin,
          rewardIndex: 0,
          state: { ...baseState, history: [winSpin] },
        })
        .mockResolvedValueOnce({
          spin: loseSpin,
          rewardIndex: 1,
          state: { ...baseState, history: [loseSpin, winSpin] },
        });

      renderPage();

      const soundBtn = await screen.findByRole("button", { name: "Переключить звук" });
      expect(soundBtn).toHaveTextContent("Звук вкл");
      await user.click(soundBtn);
      expect(soundBtn).toHaveTextContent("Звук выкл");
      await user.click(soundBtn);
      expect(soundBtn).toHaveTextContent("Звук вкл");

      await user.click(screen.getByRole("button", { name: /Крутить колесо/i }));
      expect(await screen.findByTestId("lottery-fireworks-overlay")).toBeInTheDocument();
      expect(screen.getByText(/Поздравляем! \+5 баллов CTF/i)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /Крутить колесо/i }));
      expect(await screen.findByTestId("lottery-lose-overlay")).toBeInTheDocument();
      expect(screen.getByText(/Не повезло: −3 балла CTF/i)).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Исход" })).toBeInTheDocument();
      expect(screen.getByRole("row", { name: /−3 балла CTF.*Проигрыш/ })).toBeInTheDocument();
      expect(screen.getByRole("row", { name: /\+5 баллов CTF.*Победа/ })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: originalMatchMedia,
      });
    }
  });

  it("shows live stake multiplier preview and supports step-by-step lab overflow distribution", async () => {
    const user = userEvent.setup();
    const stateWithCtf20: StudentLotteryState = {
      ...baseState,
      balances: {
        ...baseState.balances,
        ctf: 20,
      },
    };
    vi.mocked(lotteryApi.getStudentState).mockResolvedValue(stateWithCtf20);

    const step1Pending = {
      id: "ov-1",
      studentId: "st-1",
      studentName: "Студент",
      groupName: "ГР-1",
      stakeSource: "CTF" as const,
      stakeSlot: null,
      stakeAmount: 20,
      stakeMultiplier: 2,
      rewardId: "r1",
      rewardLabel: "+5 к ЛР (×2 → 10)",
      rewardType: "ADD_LAB" as const,
      rewardValue: 10,
      rewardColor: "#3b82f6",
      status: "PENDING_TARGET" as const,
      targetSlot: 1,
      appliedDelta: 2,
      previousValue: 8,
      newValue: 10,
      remainingValue: 8,
      allocations: [{ slot: 1, delta: 2, previousValue: 8, newValue: 10 }],
      targetDeadlineAt: null,
      autoApplied: false,
      createdAt: new Date().toISOString(),
      appliedAt: null,
    };

    const step2Applied = {
      ...step1Pending,
      status: "APPLIED" as const,
      targetSlot: 2,
      appliedDelta: 10,
      previousValue: 0,
      newValue: 8,
      remainingValue: 0,
      allocations: [
        { slot: 1, delta: 2, previousValue: 8, newValue: 10 },
        { slot: 2, delta: 8, previousValue: 0, newValue: 8 },
      ],
      appliedAt: new Date().toISOString(),
    };

    vi.mocked(lotteryApi.applyTarget)
      .mockResolvedValueOnce({
        spin: step1Pending,
        rewardIndex: -1,
        state: {
          ...stateWithCtf20,
          balances: {
            ...stateWithCtf20.balances,
            labs: [
              { slot: 1, label: "ЛР 1", current: 10, max: 10, accepted: true },
              { slot: 2, label: "ЛР 2", current: 0, max: 12, accepted: false },
            ],
          },
          pendingSpin: step1Pending,
        },
      })
      .mockResolvedValueOnce({
        spin: step2Applied,
        rewardIndex: -1,
        state: {
          ...stateWithCtf20,
          pendingSpin: null,
          history: [step2Applied],
        },
      });

    renderPage();

    expect(await screen.findByText(/Множитель наград: ×1/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Макс" }));
    expect(await screen.findByText(/Множитель наград: ×2/i)).toBeInTheDocument();
    expect(screen.getAllByText(/\+10 ЛР/i).length).toBeGreaterThan(0);

    // Simulate step-by-step pending distribution starting with 10 points
    vi.mocked(lotteryApi.getStudentState).mockResolvedValueOnce({
      ...stateWithCtf20,
      pendingSpin: {
        ...step1Pending,
        targetSlot: null,
        appliedDelta: 0,
        previousValue: null,
        newValue: null,
        remainingValue: 10,
        allocations: [],
      },
    });
    renderPage();

    expect(await screen.findByText(/Осталось распределить:/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /ЛР 1/i }).pop()!);

    // Modal stays open with remaining 8 and Lab 1 disabled ("Уже максимум")
    await waitFor(() => {
      expect(screen.getByText("8 б.")).toBeInTheDocument();
    });
    expect(screen.getByText(/Уже максимум/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /ЛР 2/i }).pop()!);
    await waitFor(() => {
      expect(lotteryApi.applyTarget).toHaveBeenCalledTimes(2);
    });
  });

  it("unlocks cross-category LAB and CTF transfer when all configured KTs are maxed on ADD_KT", async () => {
    const user = userEvent.setup();
    const maxedKtState: StudentLotteryState = {
      ...baseState,
      balances: {
        ...baseState.balances,
        ctf: 15,
        labs: [
          { slot: 1, label: "ЛР 1", current: 7, max: 10, accepted: true },
          { slot: 2, label: "ЛР 2", current: 12, max: 12, accepted: true },
        ],
        kts: [
          { slot: 1, label: "КТ 1", current: 25, max: 25, selectableForAdd: true },
          { slot: 2, label: "КТ 2", current: 0, max: 0, selectableForAdd: false },
        ],
      },
      pendingSpin: {
        id: "kt-full-1",
        studentId: "st-1",
        studentName: "Студент",
        groupName: "ГР-1",
        stakeSource: "CTF",
        stakeSlot: null,
        stakeAmount: 10,
        stakeMultiplier: 1,
        rewardId: "r-kt",
        rewardLabel: "+5 к КТ",
        rewardType: "ADD_KT",
        rewardValue: 5,
        rewardColor: "#8b5cf6",
        status: "PENDING_TARGET",
        targetSlot: null,
        appliedDelta: 0,
        previousValue: null,
        newValue: null,
        remainingValue: 5,
        allocations: [],
        targetDeadlineAt: null,
        autoApplied: false,
        createdAt: new Date().toISOString(),
        appliedAt: null,
      },
    };

    const afterLabStep = {
      ...maxedKtState.pendingSpin!,
      remainingValue: 2,
      appliedDelta: 3,
      allocations: [{ source: "LAB" as const, slot: 1, delta: 3, previousValue: 7, newValue: 10 }],
    };

    vi.mocked(lotteryApi.getStudentState).mockResolvedValue(maxedKtState);
    vi.mocked(lotteryApi.applyTarget)
      .mockResolvedValueOnce({
        spin: afterLabStep,
        rewardIndex: -1,
        state: {
          ...maxedKtState,
          balances: {
            ...maxedKtState.balances,
            labs: [
              { slot: 1, label: "ЛР 1", current: 10, max: 10, accepted: true },
              { slot: 2, label: "ЛР 2", current: 12, max: 12, accepted: true },
            ],
          },
          pendingSpin: afterLabStep,
        },
      })
      .mockResolvedValueOnce({
        spin: {
          ...afterLabStep,
          status: "APPLIED",
          remainingValue: 0,
          appliedDelta: 5,
          allocations: [
            ...afterLabStep.allocations,
            { source: "CTF" as const, slot: null, delta: 2, previousValue: 15, newValue: 17 },
          ],
          appliedAt: new Date().toISOString(),
        },
        rewardIndex: -1,
        state: {
          ...maxedKtState,
          pendingSpin: null,
        },
      });

    renderPage();

    expect(
      await screen.findByText(/Все доступные контрольные точки \(КТ\) заполнены на максимум/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /ЛР 1/i }));
    await waitFor(() => {
      expect(lotteryApi.applyTarget).toHaveBeenCalledWith("kt-full-1", 1, "LAB");
    });

    const ctfBtn = await screen.findByRole("button", { name: /Зачислить остаток в CTF \(\+2 б\.\)/i });
    await user.click(ctfBtn);
    await waitFor(() => {
      expect(lotteryApi.applyTarget).toHaveBeenCalledWith("kt-full-1", null, "CTF");
    });
  });
});
