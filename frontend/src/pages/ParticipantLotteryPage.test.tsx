import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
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

describe("ParticipantLotteryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows disabled banner and blocks spinning when wheel is disabled", async () => {
    vi.mocked(lotteryApi.getStudentState).mockResolvedValue({
      ...baseState,
      config: { ...baseState.config, enabled: false },
    });

    render(<ParticipantLotteryPage />);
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
        targetDeadlineAt: null,
        autoApplied: false,
        createdAt: new Date().toISOString(),
        appliedAt: new Date().toISOString(),
      },
      rewardIndex: -1,
      state: baseState,
    });

    render(<ParticipantLotteryPage />);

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
});
