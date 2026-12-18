import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLotteryPage } from "./AdminLotteryPage";
import { lotteryApi } from "@/shared/api/services/lottery";
import type { AdminLotteryState } from "@/shared/types/lottery";

vi.mock("@/shared/api/services/lottery", () => ({
  lotteryApi: {
    getAdminState: vi.fn(),
    updateAdminConfig: vi.fn(),
    toggleEnabled: vi.fn(),
    forceApplySpin: vi.fn(),
  },
}));

const mockAdminState: AdminLotteryState = {
  config: {
    enabled: false,
    title: "Додеп",
    description: "Описание колеса",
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
      label: "+5 баллов CTF",
      rewardType: "ADD_CTF",
      rewardValue: 5,
      weight: 25,
      probabilityPercent: 100,
      color: "#10b981",
      sortOrder: 0,
      active: true,
    },
  ],
  spins: [
    {
      id: "spin-1",
      studentId: "st-1",
      studentName: "Иванов Иван",
      groupName: "Б21-501",
      stakeSource: "CTF",
      stakeSlot: null,
      stakeAmount: 10,
      stakeMultiplier: 1,
      rewardId: "r1",
      rewardLabel: "−3 к ЛР",
      rewardType: "SUB_LAB",
      rewardValue: 3,
      rewardColor: "#ef4444",
      status: "PENDING_TARGET",
      targetSlot: null,
      appliedDelta: null,
      previousValue: null,
      newValue: null,
      remainingValue: 3,
      allocations: [],
      targetDeadlineAt: new Date(Date.now() + 600000).toISOString(),
      autoApplied: false,
      createdAt: new Date().toISOString(),
      appliedAt: null,
    },
  ],
};

describe("AdminLotteryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lotteryApi.getAdminState).mockResolvedValue(mockAdminState);
    vi.mocked(lotteryApi.toggleEnabled).mockResolvedValue({
      ...mockAdminState.config,
      enabled: true,
    });
    vi.mocked(lotteryApi.updateAdminConfig).mockResolvedValue(mockAdminState);
    vi.mocked(lotteryApi.forceApplySpin).mockResolvedValue({
      ...mockAdminState.spins[0],
      status: "APPLIED",
      targetSlot: 1,
      appliedDelta: -3,
      previousValue: 8,
      newValue: 5,
      remainingValue: 0,
      allocations: [{ slot: 1, delta: -3, previousValue: 8, newValue: 5 }],
      autoApplied: true,
    });
  });

  it("searches by name and group locally, then filters the history on Enter", async () => {
    const user = userEvent.setup();
    const players = [
      { id: "a", name: "Семёнов Пётр", groupId: "g1", groupName: "104" },
      { id: "b", name: "Семёнов Пётр", groupId: "g2", groupName: "105" },
    ];
    vi.mocked(lotteryApi.getAdminState).mockResolvedValue({
      ...mockAdminState, historyInfo: { players, total: 2, pageSize: 100 },
    });
    render(<MemoryRouter><AdminLotteryPage /></MemoryRouter>);
    const search = await screen.findByRole("button", { name: "Найти студента" });
    await user.click(search);
    const input = screen.getByRole("searchbox");
    expect(input).toHaveFocus();
    await user.keyboard("ПЕТР семен 105");
    expect(screen.getByText("Найдено: 1")).toBeInTheDocument();
    expect(lotteryApi.getAdminState).toHaveBeenCalledTimes(1);
    await user.keyboard("{Enter}");
    expect(lotteryApi.getAdminState).toHaveBeenLastCalledWith("?studentId=b");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Фильтр по группе"), "g1");
    await user.click(search);
    expect(screen.getByRole("searchbox")).toHaveValue("");
    await user.keyboard("105");
    expect(screen.getByText(/Студент не найден/)).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox"));
    await user.click(screen.getByRole("button", { name: "Семёнов Пётр 104" }));
    expect(lotteryApi.getAdminState).toHaveBeenLastCalledWith("?groupId=g1&studentId=a");
  });

  it("filters wheel history by group and student, preserving filters when paging", async () => {
    const user = userEvent.setup();
    const players = [
      { id: "st-1", name: "Иванов Иван", groupId: "g1", groupName: "Б21-501" },
      { id: "st-2", name: "Иванов Иван", groupId: null, groupName: null },
    ];
    vi.mocked(lotteryApi.getAdminState).mockResolvedValue({
      ...mockAdminState, historyInfo: { players, total: 101, pageSize: 100 },
    });
    render(<MemoryRouter><AdminLotteryPage /></MemoryRouter>);
    const group = await screen.findByLabelText("Фильтр по группе");
    const student = screen.getByLabelText("Фильтр по студенту");
    expect(screen.getByRole("option", { name: "Иванов Иван · Б21-501" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Иванов Иван · Без группы" })).toBeInTheDocument();
    await user.selectOptions(group, "g1");
    expect(screen.queryByRole("option", { name: "Иванов Иван · Без группы" })).toBeNull();
    await user.selectOptions(student, "st-1");
    await user.selectOptions(screen.getByLabelText("Источник ставки"), "CTF");
    await user.selectOptions(screen.getByLabelText("Сортировка истории"), "oldest");
    await user.click(screen.getByRole("button", { name: "Далее" }));
    expect(lotteryApi.getAdminState).toHaveBeenLastCalledWith("?groupId=g1&studentId=st-1&source=CTF&oldest=true&page=1");
    expect(screen.getByText("Показано 101–101 из 101")).toBeInTheDocument();
    await user.selectOptions(group, "ungrouped");
    expect(lotteryApi.getAdminState).toHaveBeenLastCalledWith("?ungrouped=true&source=CTF&oldest=true");
    expect(student).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Сбросить фильтры" }));
    expect(lotteryApi.getAdminState).toHaveBeenLastCalledWith("");
    expect(group).toHaveValue("");
  });

  it("loads config, toggles wheel, adds reward and saves, and force-applies pending spin", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminLotteryPage /></MemoryRouter>);

    expect(await screen.findByText("Додеп / Лотерейное колесо")).toBeInTheDocument();
    expect(screen.getByText("Отключено")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Включить колесо/i }));
    await waitFor(() => {
      expect(lotteryApi.toggleEnabled).toHaveBeenCalledWith(true);
    });

    await user.click(screen.getByRole("button", { name: /Добавить сектор/i }));
    await user.click(screen.getByRole("button", { name: /Сохранить настройки/i }));
    await waitFor(() => {
      expect(lotteryApi.updateAdminConfig).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole("button", { name: /Применить принудительно/i }));
    await waitFor(() => {
      expect(lotteryApi.forceApplySpin).toHaveBeenCalledWith("spin-1");
    });
    expect(await screen.findByText("Авто-списание")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Исход" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Проигрыш" })).toBeInTheDocument();
  });
});
