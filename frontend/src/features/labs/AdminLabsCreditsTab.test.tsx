import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupsApi } from "@/shared/api/services/groups";
import {
  labsApi,
  type AdminStudentLabSummaryDto,
  type StudentLabsOverviewDto,
} from "@/shared/api/services/labs";
import { AdminLabsCreditsTab } from "./AdminLabsCreditsTab";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/labs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/labs")>();
  return {
    ...actual,
    labsApi: {
      ...actual.labsApi,
      getAdminStudents: vi.fn(),
      getAdminStudentLabs: vi.fn(),
      updateLabCredit: vi.fn(),
      acceptAllScoredLabs: vi.fn(),
      bulkCredit: vi.fn(),
    },
  };
});

const makeSummary = (
  studentId: string,
  fullName: string,
  groupId: string,
  groupName: string,
  pendingConfirmationCount: number,
  acceptedLabsCount = 0,
): AdminStudentLabSummaryDto => ({
  studentId,
  fullName,
  studentCode: `ST-${studentId}`,
  groupId,
  groupName,
  status: "active",
  totalScore: pendingConfirmationCount * 10 + acceptedLabsCount * 10,
  lPercent: 50,
  acceptedLabsCount,
  pendingConfirmationCount,
  notStartedCount: 8 - pendingConfirmationCount - acceptedLabsCount,
  isEligible: acceptedLabsCount === 8,
  labs: Array.from({ length: 8 }, (_, idx) => ({
    labNumber: idx + 1,
    score: idx < pendingConfirmationCount + acceptedLabsCount ? 10 : 0,
    maxScore: 10,
    accepted: idx < acceptedLabsCount,
    status:
      idx < acceptedLabsCount
        ? "accepted"
        : idx < pendingConfirmationCount + acceptedLabsCount
          ? "needs_confirm"
          : "not_started",
  })),
});

const makeDetail = (studentId: string, fullName: string): StudentLabsOverviewDto => ({
  studentId,
  fullName,
  studentCode: `ST-${studentId}`,
  groupId: "g-1",
  groupName: "ИБ-101",
  studentStatus: "active",
  totalScore: 22,
  maxTotalScore: 143,
  lPercent: 15.38,
  acceptedLabsCount: 1,
  pendingConfirmationCount: 1,
  notStartedCount: 6,
  isEligible: false,
  labs: [
    {
      labNumber: 1,
      score: 10,
      maxScore: 10,
      rawScore: 5,
      maxRawScore: 5,
      defenseScore: 5,
      maxDefenseScore: 5,
      penaltyCoefficient: 1,
      accepted: false,
      status: "needs_confirm",
      history: [
        {
          id: "h-1",
          labNumber: 1,
          source: "ROULETTE",
          oldScore: 0,
          newScore: 10,
          delta: 10,
          oldAccepted: false,
          newAccepted: false,
          reason: "Рулетка «Додеп»",
          actorUserId: null,
          actorName: "Система",
          createdAt: "2026-12-20T12:00:00Z",
        },
      ],
    },
    {
      labNumber: 2,
      score: 12,
      maxScore: 12,
      rawScore: 6,
      maxRawScore: 6,
      defenseScore: 6,
      maxDefenseScore: 6,
      penaltyCoefficient: 1,
      accepted: true,
      status: "accepted",
      history: [],
    },
    ...Array.from({ length: 6 }, (_, i) => ({
      labNumber: i + 3,
      score: 0,
      maxScore: 15,
      rawScore: 0,
      maxRawScore: 7,
      defenseScore: 0,
      maxDefenseScore: 8,
      penaltyCoefficient: 1,
      accepted: false,
      status: "not_started" as const,
      history: [],
    })),
  ],
});

describe("AdminLabsCreditsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "g-1", name: "ИБ-101" } as never,
      { id: "g-2", name: "ИБ-102" } as never,
    ]);
    vi.mocked(labsApi.getAdminStudents).mockResolvedValue([
      makeSummary("1", "Яковлев Иван", "g-1", "ИБ-101", 2),
      makeSummary("2", "Ёлкин Сергей", "g-2", "ИБ-102", 0, 8),
      makeSummary("3", "Егоров Андрей", "g-1", "ИБ-101", 1),
      makeSummary("4", "Абрамов Дмитрий", "g-1", "ИБ-101", 1, 1),
    ]);
    vi.mocked(labsApi.getAdminStudentLabs).mockImplementation(async (studentId) =>
      makeDetail(studentId, "Абрамов Дмитрий"),
    );
  });

  it("displays students sorted alphabetically (ru-RU) and filters by search, group, and pending checkbox", async () => {
    const user = userEvent.setup();
    render(<AdminLabsCreditsTab />);

    await waitFor(() => {
      expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0);
    });

    const list = screen.getByRole("region", { name: "Список студентов" });
    const buttons = within(list).getAllByRole("button");
    const names = buttons.map((b) => b.getAttribute("data-student-name"));
    expect(names).toEqual([
      "Абрамов Дмитрий",
      "Егоров Андрей",
      "Ёлкин Сергей",
      "Яковлев Иван",
    ]);

    await user.click(screen.getByLabelText("Ждут зачёта"));
    expect(within(list).queryByText("Ёлкин Сергей")).not.toBeInTheDocument();
    expect(within(list).getByText("Абрамов Дмитрий")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Группа"), "g-1");
    await user.type(screen.getByPlaceholderText(/Поиск по ФИО/i), "Егор");

    expect(within(list).getByText("Егоров Андрей")).toBeInTheDocument();
    expect(within(list).queryByText("Абрамов Дмитрий")).not.toBeInTheDocument();
  });

  it("loads student detail, toggles lab credit with note, and accepts all scored labs", async () => {
    const user = userEvent.setup();
    const updatedAfterCredit: StudentLabsOverviewDto = {
      ...makeDetail("4", "Абрамов Дмитрий"),
      acceptedLabsCount: 2,
      pendingConfirmationCount: 0,
      labs: makeDetail("4", "Абрамов Дмитрий").labs.map((l) =>
        l.labNumber === 1
          ? {
              ...l,
              accepted: true,
              status: "accepted",
              history: [
                {
                  id: "h-new",
                  labNumber: 1,
                  source: "ADMIN_CREDIT",
                  oldScore: 10,
                  newScore: 10,
                  delta: 0,
                  oldAccepted: false,
                  newAccepted: true,
                  reason: "Защита принята",
                  actorUserId: "a-1",
                  actorName: "Админ",
                  createdAt: "2026-12-22T10:00:00Z",
                },
                ...l.history,
              ],
            }
          : l,
      ),
    };

    vi.mocked(labsApi.updateLabCredit).mockResolvedValue(updatedAfterCredit);
    vi.mocked(labsApi.acceptAllScoredLabs).mockResolvedValue(updatedAfterCredit);

    render(<AdminLabsCreditsTab />);

    await waitFor(() => {
      expect(labsApi.getAdminStudentLabs).toHaveBeenCalledWith("4");
      expect(screen.getByText("Рулетка «Додеп»")).toBeInTheDocument();
    });

    const noteInput = screen.getByPlaceholderText(/Примечание/i);
    await user.type(noteInput, "Защита принята");
    await user.click(screen.getByRole("button", { name: "Поставить зачёт" }));

    await waitFor(() => {
      expect(labsApi.updateLabCredit).toHaveBeenCalledWith("4", 1, true, "Защита принята");
      expect(screen.getByRole("button", { name: "Снять зачёт" })).toBeInTheDocument();
    });

    // Select lab 2 which is accepted and has empty history -> legacy note
    await user.click(screen.getByRole("button", { name: /ЛР 2/i }));
    expect(
      screen.getByText("Оценка выставлена до включения детального журнала изменений"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Снять зачёт" })).toBeInTheDocument();
  });

  it("calls acceptAllScoredLabs when clicking bulk accept button", async () => {
    const user = userEvent.setup();
    vi.mocked(labsApi.acceptAllScoredLabs).mockResolvedValue({
      ...makeDetail("4", "Абрамов Дмитрий"),
      acceptedLabsCount: 2,
      pendingConfirmationCount: 0,
    });

    render(<AdminLabsCreditsTab />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Зачесть все с баллами/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Зачесть все с баллами/i }));

    await waitFor(() => {
      expect(labsApi.acceptAllScoredLabs).toHaveBeenCalledWith("4", undefined);
    });
  });

  it("requires ConfirmModal confirmation before revoking a lab credit", async () => {
    const user = userEvent.setup();
    const revokedDetail: StudentLabsOverviewDto = {
      ...makeDetail("4", "Абрамов Дмитрий"),
      acceptedLabsCount: 0,
      labs: makeDetail("4", "Абрамов Дмитрий").labs.map((l) =>
        l.labNumber === 2 ? { ...l, accepted: false, status: "needs_confirm" } : l,
      ),
    };
    vi.mocked(labsApi.updateLabCredit).mockResolvedValue(revokedDetail);

    render(<AdminLabsCreditsTab />);

    await waitFor(() => {
      expect(labsApi.getAdminStudentLabs).toHaveBeenCalledWith("4");
    });

    // Switch to Lab 2 which is already accepted
    await user.click(screen.getByRole("button", { name: /ЛР 2/i }));
    await user.click(screen.getByRole("button", { name: "Снять зачёт" }));

    expect(labsApi.updateLabCredit).not.toHaveBeenCalled();

    const confirmDialog = await screen.findByRole("dialog", {
      name: "Снять зачёт по лабораторной работе?",
    });
    expect(within(confirmDialog).getByText("Абрамов Дмитрий")).toBeInTheDocument();
    expect(within(confirmDialog).getByText("Лабораторной работе №2")).toBeInTheDocument();

    await user.click(within(confirmDialog).getByRole("button", { name: "Снять зачёт" }));

    await waitFor(() => {
      expect(labsApi.updateLabCredit).toHaveBeenCalledWith("4", 2, false, undefined);
    });
  });

  it("shows inline error state with retry button when list fails to load", async () => {
    const user = userEvent.setup();
    vi.mocked(labsApi.getAdminStudents)
      .mockRejectedValueOnce(new Error("Сетевая ошибка ЛР"))
      .mockResolvedValueOnce([makeSummary("4", "Абрамов Дмитрий", "g-1", "ИБ-101", 1, 1)]);

    render(<AdminLabsCreditsTab />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Сетевая ошибка ЛР");

    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => {
      expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0);
    });
  });

  it("selects students not accepted for lab and performs bulk credit", async () => {
    const user = userEvent.setup();
    vi.mocked(labsApi.bulkCredit).mockResolvedValue({
      updatedCount: 2,
      skippedCount: 0,
      errors: [],
    });

    render(<AdminLabsCreditsTab />);
    await waitFor(() => {
      expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole("button", { name: /Выбрать всех \(не сдавших ЛР №1\)/i }));
    expect(screen.getByText("Выбрано: 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Зачесть ЛР" }));
    const modal = await screen.findByRole("dialog", { name: "Массовый зачёт ЛР (2)" });
    await user.type(within(modal).getByLabelText(/Балл/i), "9");
    await user.type(within(modal).getByLabelText(/Комментарий/i), "Пакетный зачёт");
    await user.click(within(modal).getByRole("button", { name: "Далее" }));

    const confirm = await screen.findByRole("dialog", { name: "Подтвердить массовый зачёт?" });
    await user.click(within(confirm).getByRole("button", { name: "Зачесть ЛР" }));

    await waitFor(() => {
      expect(labsApi.bulkCredit).toHaveBeenCalledWith({
        studentIds: expect.arrayContaining(["1", "3"]),
        labNumber: 1,
        score: 9,
        comment: "Пакетный зачёт",
      });
    });
  });

  it("displays actual lab count (3/3) instead of hardcoded 8 for custom 3-lab group", async () => {
    const threeLabSummary: AdminStudentLabSummaryDto = {
      studentId: "s-3",
      fullName: "Васильченко Анна",
      studentCode: "ST-3",
      groupId: "g-3",
      groupName: "3-104",
      status: "active",
      totalScore: 34,
      lPercent: 100,
      acceptedLabsCount: 3,
      pendingConfirmationCount: 0,
      notStartedCount: 0,
      isEligible: true,
      labs: [1, 2, 3].map((num) => ({
        labNumber: num,
        score: num === 1 ? 10 : 12,
        maxScore: num === 1 ? 10 : 12,
        accepted: true,
        status: "accepted",
      })),
    };
    const threeLabDetail: StudentLabsOverviewDto = {
      studentId: "s-3",
      fullName: "Васильченко Анна",
      studentCode: "ST-3",
      groupId: "g-3",
      groupName: "3-104",
      studentStatus: "active",
      totalScore: 34,
      maxTotalScore: 34,
      lPercent: 100,
      acceptedLabsCount: 3,
      pendingConfirmationCount: 0,
      notStartedCount: 0,
      isEligible: true,
      labs: [1, 2, 3].map((num) => ({
        labNumber: num,
        score: num === 1 ? 10 : 12,
        maxScore: num === 1 ? 10 : 12,
        rawScore: num === 1 ? 8 : 10,
        maxRawScore: num === 1 ? 8 : 10,
        defenseScore: 2,
        maxDefenseScore: 2,
        penaltyCoefficient: 1,
        accepted: true,
        status: "accepted",
        history: [],
      })),
    };

    vi.mocked(labsApi.getAdminStudents).mockResolvedValue([threeLabSummary]);
    vi.mocked(labsApi.getAdminStudentLabs).mockResolvedValue(threeLabDetail);

    render(<AdminLabsCreditsTab />);

    await waitFor(() => {
      expect(screen.getAllByText("Васильченко Анна").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("3/3")).toBeInTheDocument();
    expect(screen.getByText("Допущен (3/3)")).toBeInTheDocument();
    expect(screen.getByText(/Зачтено 3\/3/)).toBeInTheDocument();
    expect(screen.queryByText(/\/8/)).not.toBeInTheDocument();
  });
});
