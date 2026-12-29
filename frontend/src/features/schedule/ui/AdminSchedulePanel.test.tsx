import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduleSession } from "@/shared/types/schedule";
import { AdminSchedulePanel } from "./AdminSchedulePanel";

const mockListAdmin = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockRemove = vi.fn();
const mockListMaterials = vi.fn();
const mockUpdateCounts = vi.fn();

vi.mock("@/shared/api/services/schedule", () => ({
  scheduleApi: {
    listAdmin: (...args: unknown[]) => mockListAdmin(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    remove: (...args: unknown[]) => mockRemove(...args),
  },
}));

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    list: (...args: unknown[]) => mockListMaterials(...args),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    updateAttendanceCounts: (...args: unknown[]) => mockUpdateCounts(...args),
  },
}));

const groups = [
  { id: "g1", name: "ИБ-101", streamId: "s1", lecturesCount: 4, practicesCount: 4 },
  { id: "g2", name: "ИБ-102", streamId: "s1", lecturesCount: 6, practicesCount: 6 },
];

const streams = [{ id: "s1", name: "Поток 2026" }];

const makeSession = (overrides: Partial<ScheduleSession>): ScheduleSession => ({
  id: "sess-1",
  scope: "GROUP",
  groupId: "g1",
  groupName: "ИБ-101",
  flowId: "s1",
  flowName: "Поток 2026",
  sessionType: "LECTURE",
  cycleNumber: 1,
  title: "Вводная лекция",
  location: "Аудитория 402",
  description: "Описание занятия",
  startsAt: new Date(2026, 11, 29, 14, 0, 0).toISOString(),
  endsAt: new Date(2026, 11, 29, 15, 30, 0).toISOString(),
  materials: [],
  myAttendanceStatus: null,
  mySelfMarkedAt: null,
  canCheckIn: false,
  canCancelCheckIn: false,
  isOngoing: false,
  checkInOpensAt: new Date(2026, 11, 29, 13, 45, 0).toISOString(),
  selfMarkedCount: 0,
  presentCount: 0,
  ...overrides,
});

describe("AdminSchedulePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListAdmin.mockResolvedValue([]);
    mockListMaterials.mockResolvedValue([]);
    mockCreate.mockResolvedValue({});
    mockUpdate.mockResolvedValue({});
    mockRemove.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders custom date/time pickers instead of native inputs, shifts end time preserving duration, and submits manual end time", async () => {
    const user = userEvent.setup();

    render(
      <AdminSchedulePanel
        groups={groups}
        streams={streams}
        selectedGroupId="g1"
        selectedStreamId=""
      />,
    );

    await waitFor(() => {
      expect(mockListAdmin).toHaveBeenCalled();
    });

    await user.click(screen.getByRole("button", { name: "Назначить занятие" }));
    const modal = screen.getByRole("dialog", { name: "Назначить занятие" });

    // No native date or time inputs in the scheduling modal
    expect(modal.querySelector('input[type="date"]')).toBeNull();
    expect(modal.querySelector('input[type="time"]')).toBeNull();

    // Duration hint renders next to "Конец"
    expect(within(modal).getByText("1 ч 30 м")).toBeInTheDocument();

    // Fill title
    await user.type(
      within(modal).getByLabelText(/Название \/ тема занятия/i),
      "SQL-инъекции",
    );

    // Change start time to 18:00 -> end time shifts to 19:30 preserving 1 ч 30 м
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopover = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopover).getByRole("button", { name: "18:00" }));

    expect(within(modal).getByRole("button", { name: "Начало" })).toHaveTextContent("18:00");
    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("19:30");
    expect(within(modal).getByText("1 ч 30 м")).toBeInTheDocument();

    // Change start time to 23:00 -> end time clamps at 23:59
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopoverLate = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopoverLate).getByRole("button", { name: "23:00" }));
    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("23:59");
    expect(within(modal).getByText("59 мин")).toBeInTheDocument();

    // Switch start back to 18:00 and set custom manual end time 1945 (19:45)
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopover2 = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopover2).getByRole("button", { name: "18:00" }));

    await user.click(within(modal).getByRole("button", { name: "Конец" }));
    const endPopover = within(modal).getByRole("dialog", { name: "Выбор времени окончания" });
    const manualEndInput = within(endPopover).getByLabelText("Своё время окончания (ЧЧ:ММ)");
    await user.clear(manualEndInput);
    await user.type(manualEndInput, "1945{Enter}");

    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("19:45");
    expect(within(modal).getByText("1 ч 45 м")).toBeInTheDocument();

    // Submit form and verify ISO payload times
    await user.click(within(modal).getByRole("button", { name: "Назначить" }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    const payload = mockCreate.mock.calls[0][0] as { startsAt: string; endsAt: string; title: string };
    expect(payload.title).toBe("SQL-инъекции");
    const startDt = new Date(payload.startsAt);
    const endDt = new Date(payload.endsAt);
    expect(startDt.getHours()).toBe(18);
    expect(startDt.getMinutes()).toBe(0);
    expect(endDt.getHours()).toBe(19);
    expect(endDt.getMinutes()).toBe(45);
  });

  it("renders unified control bar, updates plan via popover, and reflects progress bars", async () => {
    const user = userEvent.setup();
    const onStreamChange = vi.fn();
    const onGroupChange = vi.fn();
    const onGroupsUpdated = vi.fn();

    mockListAdmin.mockResolvedValue([
      makeSession({ id: "l1", sessionType: "LECTURE", cycleNumber: 1, title: "Лекция 1" }),
      makeSession({ id: "p1", sessionType: "PRACTICE", cycleNumber: 1, title: "Практика 1" }),
    ]);
    mockUpdateCounts.mockResolvedValue({
      ...groups[0],
      lecturesCount: 5,
      practicesCount: 6,
    });

    render(
      <AdminSchedulePanel
        groups={groups}
        streams={streams}
        selectedGroupId="g1"
        selectedStreamId="s1"
        onStreamChange={onStreamChange}
        onGroupChange={onGroupChange}
        onGroupsUpdated={onGroupsUpdated}
      />,
    );

    await waitFor(() => expect(screen.getByText("Лекция 1")).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText("Академическая группа"), "g2");
    expect(onGroupChange).toHaveBeenCalledWith("g2");

    await user.selectOptions(screen.getByLabelText("Учебный поток"), "");
    expect(onStreamChange).toHaveBeenCalledWith("");

    const progress = screen.getByTestId("schedule-plan-progress");
    expect(within(progress).getAllByText("1 из 4")).toHaveLength(2);

    // Open plan popover and save updated limits
    await user.click(screen.getByRole("button", { name: "План: 4Л / 4П" }));
    const popover = screen.getByRole("dialog", { name: "Учебный план группы" });

    const lecInput = within(popover).getByLabelText("Количество лекций группы");
    const pracInput = within(popover).getByLabelText("Количество практик группы");
    await user.clear(lecInput);
    await user.type(lecInput, "5");
    await user.clear(pracInput);
    await user.type(pracInput, "6");
    await user.click(within(popover).getByRole("button", { name: "Сохранить план" }));

    await waitFor(() => {
      expect(mockUpdateCounts).toHaveBeenCalledWith("g1", {
        lecturesCount: 5,
        practicesCount: 6,
      });
    });

    expect(onGroupsUpdated).toHaveBeenCalledWith({
      ...groups[0],
      lecturesCount: 5,
      practicesCount: 6,
    });
    expect(screen.getByRole("button", { name: "План: 5Л / 6П" })).toBeInTheDocument();
    expect(within(progress).getByText("1 из 5")).toBeInTheDocument();
    expect(within(progress).getByText("1 из 6")).toBeInTheDocument();
  });

  it("filters sessions by type and mini-calendar date, supports month navigation, and resets date filter", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 29, 10, 0, 0));

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockListAdmin.mockResolvedValue([
      makeSession({
        id: "past-1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        title: "Прошедшая лекция",
        startsAt: new Date(2026, 11, 28, 10, 0, 0).toISOString(),
        endsAt: new Date(2026, 11, 28, 11, 30, 0).toISOString(),
      }),
      makeSession({
        id: "today-1",
        sessionType: "PRACTICE",
        cycleNumber: 1,
        title: "Практика сегодня",
        startsAt: new Date(2026, 11, 29, 14, 0, 0).toISOString(),
        endsAt: new Date(2026, 11, 29, 15, 30, 0).toISOString(),
      }),
      makeSession({
        id: "jan-1",
        sessionType: "LECTURE",
        cycleNumber: 2,
        title: "Январская лекция",
        startsAt: new Date(2027, 0, 5, 12, 0, 0).toISOString(),
        endsAt: new Date(2027, 0, 5, 13, 30, 0).toISOString(),
      }),
    ]);

    render(
      <AdminSchedulePanel
        groups={groups}
        streams={streams}
        selectedGroupId="g1"
        selectedStreamId=""
      />,
    );

    await waitFor(() => expect(screen.getByText("Практика сегодня")).toBeInTheDocument());

    const calendar = screen.getByTestId("schedule-mini-calendar");
    expect(within(calendar).getByText("Декабрь 2026")).toBeInTheDocument();
    expect(within(calendar).getByText("Пн")).toBeInTheDocument();
    expect(within(calendar).getByText("Вс")).toBeInTheDocument();

    // Upcoming vs Past sections + Сегодня badge + past opacity class
    expect(screen.getByText("Расписание (3)")).toBeInTheDocument();
    expect(screen.getByText("Текущие и предстоящие (2)")).toBeInTheDocument();
    expect(screen.getByText("Прошедшие (1)")).toBeInTheDocument();
    expect(screen.getByText("Сегодня")).toBeInTheDocument();
    expect(screen.getByText("Прошедшая лекция").closest("article")).toHaveClass(
      "sched-lesson-card--past",
    );

    // Filter by type: Лекции hides today's practice and its dot
    await user.click(screen.getByRole("button", { name: "Лекции" }));
    expect(screen.queryByText("Практика сегодня")).not.toBeInTheDocument();
    expect(screen.getByText("Прошедшая лекция")).toBeInTheDocument();
    expect(screen.getByText("Январская лекция")).toBeInTheDocument();
    // Progress card still shows full plan (2 lectures, 1 practice)
    const progress = screen.getByTestId("schedule-plan-progress");
    expect(within(progress).getByText("2 из 4")).toBeInTheDocument();
    expect(within(progress).getByText("1 из 4")).toBeInTheDocument();

    // Back to Все
    await user.click(screen.getByRole("button", { name: "Все" }));
    expect(screen.getByText("Практика сегодня")).toBeInTheDocument();

    // Click Dec 29 on mini-calendar -> filters list to Dec 29
    const dec29 = calendar.querySelector('button[data-date="2026-12-29"]') as HTMLButtonElement;
    expect(dec29).not.toBeNull();
    expect(dec29.querySelector(".sched-mini-dot--practice")).not.toBeNull();
    await user.click(dec29);

    expect(screen.getByRole("heading", { name: "Занятия на 29 декабря" })).toBeInTheDocument();
    expect(screen.getByText("Практика сегодня")).toBeInTheDocument();
    expect(screen.queryByText("Прошедшая лекция")).not.toBeInTheDocument();

    // Clicking "Показать все дни" resets date filter
    await user.click(screen.getByRole("button", { name: "Показать все дни" }));
    expect(screen.getByRole("heading", { name: "Расписание (3)" })).toBeInTheDocument();

    // Re-select Dec 29 and click same day again to toggle off
    await user.click(dec29);
    expect(screen.getByRole("heading", { name: "Занятия на 29 декабря" })).toBeInTheDocument();
    await user.click(dec29);
    expect(screen.getByRole("heading", { name: "Расписание (3)" })).toBeInTheDocument();

    // Navigate to January 2027
    await user.click(within(calendar).getByRole("button", { name: "Следующий месяц" }));
    expect(within(calendar).getByText("Январь 2027")).toBeInTheDocument();
    const jan5 = calendar.querySelector('button[data-date="2027-01-05"]') as HTMLButtonElement;
    expect(jan5.querySelector(".sched-mini-dot--lecture")).not.toBeNull();

    // Delete session and check progress updates
    await user.click(screen.getByRole("button", { name: "Удалить занятие Практика сегодня" }));
    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith("today-1"));
    await waitFor(() => expect(screen.queryByText("Практика сегодня")).not.toBeInTheDocument());
    expect(within(progress).getByText("0 из 4")).toBeInTheDocument();
  });
});
