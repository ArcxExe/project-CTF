import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attendanceApi } from "@/shared/api/services/attendance";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import type { StudentAttendanceRow } from "@/shared/types/attendance";
import { AdminAttendancePage } from "./AttendancePage";

vi.mock("@/shared/api/services/attendance");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");
vi.mock("@/features/schedule/ui/AdminSchedulePanel", () => ({
  AdminSchedulePanel: () => <div data-testid="admin-schedule-panel">Schedule</div>,
}));

const baseRow: StudentAttendanceRow = {
  studentId: "s1",
  rowNumber: 1,
  pairNumber: 1,
  fullName: "Алиса Смирнова",
  groupName: "ИБ-101",
  lectures: {},
  practices: {},
  lectureComments: {},
  practiceComments: {},
  lecturesPresentCount: 0,
  practicesPresentCount: 0,
  excusedCount: 0,
  attendancePercent: 0,
};

describe("AdminAttendancePage", () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 1024,
    });
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101" } as never]);
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(attendanceApi.getSheet).mockResolvedValue([baseRow]);
    vi.mocked(attendanceApi.updateCell).mockResolvedValue({
      ...baseRow,
      lectures: { "1": "PRESENT" },
      lecturesPresentCount: 1,
      attendancePercent: 100,
    });
    vi.mocked(attendanceApi.bulkMark).mockResolvedValue([
      {
        ...baseRow,
        lectures: { "1": "PRESENT" },
        lecturesPresentCount: 1,
        attendancePercent: 100,
      },
    ]);
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
  });

  it("supports mobile 'По занятию' mode marking student status via the same API", async () => {
    render(<MemoryRouter><AdminAttendancePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Алиса Смирнова").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: "По занятию" }));
    const mobileView = screen.getByTestId("attendance-mobile-session");
    expect(mobileView).toBeInTheDocument();

    const presentBtn = screen.getByRole("button", { name: /Присутствовал.*Алиса Смирнова/i });
    await userEvent.click(presentBtn);

    await waitFor(() => {
      expect(attendanceApi.updateCell).toHaveBeenCalledWith(
        expect.objectContaining({
          studentId: "s1",
          sessionType: "LECTURE",
          cycleNumber: 1,
          status: "PRESENT",
        }),
      );
    });
  });

  it("supports bulk marking in 'По занятию' mode", async () => {
    render(<MemoryRouter><AdminAttendancePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText("Алиса Смирнова").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: "По занятию" }));
    const bulkBtn = screen.getByRole("button", { name: /Отметить всех П/i });
    await userEvent.click(bulkBtn);

    await waitFor(() => {
      expect(attendanceApi.bulkMark).toHaveBeenCalledWith({
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        defaultStatus: "PRESENT",
      });
    });
  });

  it("cycles table header '+' bulk mark through PRESENT -> ABSENT -> null -> PRESENT", async () => {
    const secondRow: StudentAttendanceRow = {
      ...baseRow,
      studentId: "s2",
      rowNumber: 2,
      fullName: "Борис Петров",
    };
    const makeSheet = (status: "PRESENT" | "ABSENT" | null): StudentAttendanceRow[] =>
      [baseRow, secondRow].map((row) => ({
        ...row,
        lectures: (status ? { "1": status } : {}) as Record<string, "PRESENT" | "ABSENT" | null>,
        lecturesPresentCount: status === "PRESENT" ? 1 : 0,
        attendancePercent: status === "PRESENT" ? 100 : 0,
      }));

    vi.mocked(attendanceApi.getSheet).mockResolvedValue(makeSheet(null));
    vi.mocked(attendanceApi.bulkMark)
      .mockResolvedValueOnce(makeSheet("PRESENT"))
      .mockResolvedValueOnce(makeSheet("ABSENT"))
      .mockResolvedValueOnce(makeSheet(null))
      .mockResolvedValueOnce(makeSheet("PRESENT"));

    render(<MemoryRouter><AdminAttendancePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument());

    // 1st click: empty -> PRESENT
    await userEvent.click(
      screen.getByRole("button", { name: "Отметить всех присутствующими (П): Лекция 1" }),
    );
    await waitFor(() => {
      expect(attendanceApi.bulkMark).toHaveBeenNthCalledWith(1, {
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        defaultStatus: "PRESENT",
      });
    });

    // 2nd click: all PRESENT -> ABSENT
    await userEvent.click(
      screen.getByRole("button", { name: "Отметить всех отсутствующими (Н): Лекция 1" }),
    );
    await waitFor(() => {
      expect(attendanceApi.bulkMark).toHaveBeenNthCalledWith(2, {
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        defaultStatus: "ABSENT",
      });
    });

    // 3rd click: all ABSENT -> null ("—")
    await userEvent.click(
      screen.getByRole("button", { name: "Сбросить отметки группы (—): Лекция 1" }),
    );
    await waitFor(() => {
      expect(attendanceApi.bulkMark).toHaveBeenNthCalledWith(3, {
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        defaultStatus: null,
      });
    });

    // 4th click: all empty -> PRESENT again
    await userEvent.click(
      screen.getByRole("button", { name: "Отметить всех присутствующими (П): Лекция 1" }),
    );
    await waitFor(() => {
      expect(attendanceApi.bulkMark).toHaveBeenNthCalledWith(4, {
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
        defaultStatus: "PRESENT",
      });
    });
  });

  it("defaults to 'По занятию' on mobile viewport and switches to 'Таблица'", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 375,
    });

    const { container } = render(<MemoryRouter><AdminAttendancePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId("attendance-mobile-session")).toBeInTheDocument());
    expect(container.querySelector("table")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Таблица" }));
    expect(container.querySelector("table")).toBeInTheDocument();
  });

  it("renders SELF_MARKED 'О' and confirms it via О→П button", async () => {
    const selfMarkedRow: StudentAttendanceRow = {
      ...baseRow,
      lectures: { "1": "SELF_MARKED" },
      lecturesPresentCount: 0,
      attendancePercent: 0,
    };
    const confirmedRow: StudentAttendanceRow = {
      ...baseRow,
      lectures: { "1": "PRESENT" },
      lecturesPresentCount: 1,
      attendancePercent: 100,
    };
    vi.mocked(attendanceApi.getSheet).mockResolvedValue([selfMarkedRow]);
    vi.mocked(attendanceApi.confirmSelfMarked).mockResolvedValue([confirmedRow]);

    render(
      <MemoryRouter>
        <AdminAttendancePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Лекция 1 — Алиса Смирнова: Отметился сам/i })).toHaveTextContent("О");

    await userEvent.click(screen.getByRole("button", { name: /Подтвердить О в П: Лекция 1/i }));
    await waitFor(() => {
      expect(attendanceApi.confirmSelfMarked).toHaveBeenCalledWith({
        groupId: "g1",
        sessionType: "LECTURE",
        cycleNumber: 1,
      });
    });
  });

  it("hides attendance sheet filter card and legend/hint card on the Schedule tab", async () => {
    render(
      <MemoryRouter>
        <AdminAttendancePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument());
    expect(screen.getByLabelText("Академическая группа")).toBeInTheDocument();
    expect(
      screen.getByText(/Одиночный клик по ячейке циклически меняет статус/i),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Расписание" }));
    expect(screen.getByTestId("admin-schedule-panel")).toBeInTheDocument();
    expect(screen.queryByLabelText("Академическая группа")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Одиночный клик по ячейке циклически меняет статус/i),
    ).not.toBeInTheDocument();
  });

  it("applies matching status color classes across lectures, practices, and all modes", async () => {
    const richRow: StudentAttendanceRow = {
      ...baseRow,
      lectures: { "1": "PRESENT", "2": "ABSENT", "3": "EXCUSED", "4": "SELF_MARKED" },
      practices: { "1": "PRESENT", "2": "ABSENT" },
      lecturesPresentCount: 1,
      practicesPresentCount: 1,
      excusedCount: 1,
      attendancePercent: 50,
    };
    vi.mocked(attendanceApi.getSheet).mockResolvedValue([richRow]);

    render(
      <MemoryRouter>
        <AdminAttendancePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /Лекция 1 — Алиса Смирнова: Присутствовал/i }))
      .toHaveClass("attendance-cell", "attendance-cell--present");
    expect(screen.getByRole("button", { name: /Лекция 2 — Алиса Смирнова: Пропуск/i }))
      .toHaveClass("attendance-cell", "attendance-cell--absent");
    expect(screen.getByRole("button", { name: /Лекция 3 — Алиса Смирнова: Уважительная причина/i }))
      .toHaveClass("attendance-cell", "attendance-cell--excused");
    expect(screen.getByRole("button", { name: /Лекция 4 — Алиса Смирнова: Отметился сам/i }))
      .toHaveClass("attendance-cell", "attendance-cell--self-marked");
    const emptyCell = screen.getByRole("button", { name: /Лекция 5 — Алиса Смирнова: не отмечено/i });
    expect(emptyCell).toHaveClass("attendance-cell");
    expect(emptyCell.className).not.toMatch(/attendance-cell--(present|absent|excused|self-marked)/);

    // Practices tab
    await userEvent.click(screen.getByRole("button", { name: /Практики/i }));
    expect(screen.getByRole("button", { name: /Практика 1 — Алиса Смирнова: Присутствовал/i }))
      .toHaveClass("attendance-cell--present");
    expect(screen.getByRole("button", { name: /Практика 2 — Алиса Смирнова: Пропуск/i }))
      .toHaveClass("attendance-cell--absent");

    // All tab
    await userEvent.click(screen.getByRole("button", { name: /Все \(Лек/i }));
    expect(screen.getByRole("button", { name: /Лекция 1 — Алиса Смирнова: Присутствовал/i }))
      .toHaveClass("attendance-cell--present");
    expect(screen.getByRole("button", { name: /Практика 2 — Алиса Смирнова: Пропуск/i }))
      .toHaveClass("attendance-cell--absent");
  });
});
