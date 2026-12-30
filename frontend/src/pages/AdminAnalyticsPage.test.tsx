import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsApi } from "@/shared/api/services/analytics";
import { gradebookApi } from "@/shared/api/services/gradebook";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi, type AdminStudentAttempt } from "@/shared/api/services/students";
import { AdminAnalyticsPage } from "./AdminAnalyticsPage";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/analytics");
vi.mock("@/shared/api/services/gradebook");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");
vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getStudentAttempts: vi.fn(),
  },
}));

const baseStudent = {
  id: "stu-1",
  fullName: "Иван Иванов",
  fio: "Иван Иванов",
  pairNumber: 1,
  groupName: "БИТ-21",
  status: "ACTIVE",
  labScore: 120,
  exactLabScore: 120,
  acceptedLabsCount: 8,
  isEligible: true,
  lPercent: 84,
  ktScore: 80,
  kPercent: 80,
  totalPoints: 200,
  ctfScore: 200,
  ctfCoeff: 1,
  cPercent: 100,
  token: "TOK-1",
  v1: 84,
  v2: 100,
  totalScore: 88,
  totalScore100: 88,
  sScore: 88,
  recommendedGrade: "5",
  numericGrade: 5,
  attendancePercent: 95,
};

describe("AdminAnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([]);
    vi.mocked(gradebookApi.exportXlsx).mockResolvedValue(undefined);
    vi.mocked(studentsApi.getStudentAttempts).mockResolvedValue([]);
    vi.mocked(studentsApi.getStudentAttempts).mockResolvedValue([]);

    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValue({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 120,
        avgCtfScore: 200,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        avgLabPercent: 84,
        avgKtScore: 80,
        avgKtPercent: 80,
        avgCtfPercent: 100,
        avgSScore: 88,
        labAdmissionPercentage: 100,
        avgAttendancePercent: 95,
        grade5Count: 1,
        grade4Count: 0,
        grade3Count: 0,
        grade2Count: 0,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [baseStudent],
    });

    vi.mocked(analyticsApi.getTaskAnalytics).mockResolvedValue([]);

    vi.mocked(analyticsApi.getStudentTestAnalytics).mockResolvedValue([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        testId: "test-1",
        testTitle: "КТ 1",
        status: "COMPLETED",
        score: 40,
        maxScore: 50,
        percentage: 80,
        passingScore: 50,
        date: "2026-12-08T10:25:00Z",
        startedAt: "2026-12-08T10:00:00Z",
        completedAt: "2026-12-08T10:25:00Z",
        durationSeconds: 1500,
      },
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        testId: "test-2",
        testTitle: "Тест 2",
        status: "IN_PROGRESS",
        score: 0,
        maxScore: 20,
        percentage: 0,
        passingScore: 50,
        date: "2026-12-08T11:00:00Z",
        startedAt: "2026-12-08T11:00:00Z",
        completedAt: "-",
        durationSeconds: 180,
      },
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        testId: "test-3",
        testTitle: "Тест 3 (не начат)",
        status: "NOT_STARTED",
        score: 0,
        maxScore: 30,
        percentage: 0,
        passingScore: 50,
        date: "-",
        startedAt: "-",
        completedAt: "-",
        durationSeconds: null,
      },
    ]);

    vi.mocked(analyticsApi.getStudentChallengeAnalytics).mockResolvedValue([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        challengeId: "task-1",
        challengeName: "SQLi Basics",
        category: "WEB",
        maxScore: 100,
        solved: true,
        scoreAwarded: 100,
        attemptsCount: 2,
        date: "2026-12-08T10:30:00Z",
        competitionIds: ["comp-1"],
        competitionTitles: ["Осенний CTF 2026"],
        startedAt: "2026-12-08T10:00:00Z",
        solvedAt: "2026-12-08T10:30:00Z",
        durationSeconds: 1800,
      },
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        challengeId: "task-2",
        challengeName: "RSA Easy",
        category: "CRYPTO",
        maxScore: 200,
        solved: false,
        scoreAwarded: 0,
        attemptsCount: 1,
        date: "2026-12-08T11:00:00Z",
        competitionIds: ["comp-2"],
        competitionTitles: ["Зимний CTF 2026"],
        startedAt: "2026-12-08T10:45:00Z",
        solvedAt: "-",
        durationSeconds: null,
      },
    ]);

    vi.mocked(analyticsApi.getCtfCompetitionAnalytics).mockImplementation(async (competitionId) => {
      const selectedId = competitionId || "comp-1";
      const isSecond = selectedId === "comp-2";
      return {
        totalCompetitionsCount: 2,
        competitions: [
          {
            id: "comp-1",
            title: "Осенний CTF 2026",
            status: "ACTIVE",
            startDate: "2026-12-19T09:45:00",
            endDate: "2026-12-19T10:45:00",
            totalTasksCount: 2,
            maxScore: 300,
            participatedStudentsCount: 1,
            solvedStudentsCount: 1,
            avgScore: 200,
            totalStudentsCount: 2,
            visibilityScope: "TARGETED",
            targetGroupNames: ["БИТ-21"],
          },
          {
            id: "comp-2",
            title: "Зимний CTF 2026",
            status: "COMPLETED",
            startDate: "2026-12-01T09:00:00",
            endDate: "2026-12-02T18:00:00",
            totalTasksCount: 1,
            maxScore: 200,
            participatedStudentsCount: 1,
            solvedStudentsCount: 0,
            avgScore: 0,
            totalStudentsCount: 1,
            visibilityScope: "ALL",
          },
        ],
        selectedCompetitionId: selectedId,
        selectedCompetition: {
          id: selectedId,
          title: isSecond ? "Зимний CTF 2026" : "Осенний CTF 2026",
          status: isSecond ? "COMPLETED" : "ACTIVE",
          startDate: isSecond ? "2026-12-01T09:00:00" : "2026-12-19T09:45:00",
          endDate: isSecond ? "2026-12-02T18:00:00" : "2026-12-19T10:45:00",
          totalTasksCount: isSecond ? 1 : 2,
          maxScore: isSecond ? 200 : 300,
          participatedStudentsCount: 1,
          solvedStudentsCount: isSecond ? 0 : 1,
          avgScore: isSecond ? 0 : 200,
          totalStudentsCount: isSecond ? 1 : 2,
          visibilityScope: isSecond ? "ALL" : "TARGETED",
          targetGroupNames: isSecond ? [] : ["БИТ-21"],
        },
        students: isSecond
          ? [
              {
                studentId: "stu-1",
                studentName: "Иван Иванов",
                groupName: "БИТ-21",
                status: "TIME_EXPIRED",
                solvedTasksCount: 0,
                totalTasksCount: 1,
                scoreAwarded: 0,
                maxScore: 200,
                percentage: 0,
                attemptsCount: 1,
                incorrectAttempts: 1,
                startedAt: "2026-12-08T10:45:00Z",
                lastSolvedAt: "-",
                durationSeconds: null,
                tasks: [],
              },
            ]
          : [
              {
                studentId: "stu-1",
                studentName: "Иван Иванов",
                groupName: "БИТ-21",
                status: "PARTIAL",
                solvedTasksCount: 2,
                totalTasksCount: 3,
                scoreAwarded: 200,
                maxScore: 300,
                percentage: 66.7,
                attemptsCount: 3,
                incorrectAttempts: 1,
                startedAt: "2026-12-08T09:15:00Z",
                lastSolvedAt: "2026-12-08T10:30:00Z",
                durationSeconds: 4500,
                tasks: [
                  {
                    challengeId: "task-1",
                    challengeName: "SQLi Basics",
                    category: "WEB",
                    maxScore: 100,
                    solved: true,
                    scoreAwarded: 100,
                    attemptsCount: 2,
                    incorrectAttempts: 1,
                    startedAt: "2026-12-08T09:15:00Z",
                    solvedAt: "2026-12-08T09:45:00Z",
                    durationSeconds: 1800,
                  },
                ],
              },
              {
                studentId: "stu-idle",
                studentName: "Неактивный Студент",
                groupName: "БИТ-21",
                status: "NOT_STARTED",
                solvedTasksCount: 0,
                totalTasksCount: 3,
                scoreAwarded: 0,
                maxScore: 300,
                percentage: 0,
                attemptsCount: 0,
                incorrectAttempts: 0,
                startedAt: "-",
                lastSolvedAt: "-",
                durationSeconds: null,
                tasks: [],
              },
            ],
        tasks: isSecond
          ? [
              {
                challengeId: "task-2",
                taskCode: "CRY-001",
                challengeName: "RSA Easy",
                category: "CRYPTO",
                maxScore: 200,
                solvedCount: 0,
                totalStudentsCount: 1,
                solvePercentage: 0,
                firstBloodStudentName: "-",
                firstBloodTime: "-",
                incorrectAttempts: 1,
                avgSolveDurationSeconds: null,
              },
            ]
          : [
              {
                challengeId: "task-1",
                taskCode: "WEB-001",
                challengeName: "SQLi Basics",
                category: "WEB",
                maxScore: 100,
                solvedCount: 1,
                totalStudentsCount: 2,
                solvePercentage: 50,
                firstBloodStudentName: "Иван Иванов",
                firstBloodTime: "2026-12-08T09:45:00Z",
                incorrectAttempts: 1,
                avgSolveDurationSeconds: 1800,
              },
              {
                challengeId: "task-2",
                taskCode: "CRY-001",
                challengeName: "RSA Easy",
                category: "CRYPTO",
                maxScore: 200,
                solvedCount: 0,
                totalStudentsCount: 2,
                solvePercentage: 0,
                firstBloodStudentName: "-",
                firstBloodTime: "-",
                incorrectAttempts: 0,
                avgSolveDurationSeconds: null,
              },
            ],
      };
    });
  });

  it("combines CSV and XLSX export into one dropdown button", async () => {
    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    const exportBtn = await screen.findByRole("button", { name: "Экспорт" });
    await user.click(exportBtn);

    const xlsxItem = await screen.findByRole("menuitem", { name: /Экспорт Ведомости \(\.xlsx\)/ });
    await user.click(xlsxItem);
    expect(gradebookApi.exportXlsx).toHaveBeenCalledWith(undefined, undefined);

    await user.click(exportBtn);
    expect(screen.getByRole("menuitem", { name: /Экспорт аналитики \(CSV\)/ })).toBeInTheDocument();
  });

  it("renders KPI progress cards and grade distribution pills", async () => {
    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Лабораторные (ЛР 1–8)")).toBeInTheDocument();
    });
    expect(screen.getByText("Допуск по ЛР (8 из 8)")).toBeInTheDocument();
    expect(screen.getByText("Контрольные точки (КТ 1–4)")).toBeInTheDocument();
    expect(screen.getByText("Практикум CTF (норма 40)")).toBeInTheDocument();
    expect(screen.getByText("Ср. Успеваемость (S%)")).toBeInTheDocument();
    expect(screen.getByText("Распределение оценок")).toBeInTheDocument();
    expect(screen.getByText("5: 1")).toBeInTheDocument();
    expect(screen.getByText("2: 0")).toBeInTheDocument();
  });

  it("filters and sorts students in summary tab", async () => {
    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValueOnce({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 80,
        avgCtfScore: 100,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        avgLabPercent: 56,
        avgKtScore: 50,
        avgKtPercent: 50,
        avgCtfPercent: 50,
        avgSScore: 60,
        labAdmissionPercentage: 50,
        avgAttendancePercent: 75,
        grade5Count: 1,
        grade4Count: 0,
        grade3Count: 0,
        grade2Count: 1,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [
        { ...baseStudent, id: "stu-1", fio: "Яковлев Яков", fullName: "Яковлев Яков", pairNumber: 2, sScore: 90, isEligible: true },
        { ...baseStudent, id: "stu-2", fio: "Антонов Антон", fullName: "Антонов Антон", pairNumber: 1, sScore: 30, isEligible: false, numericGrade: 2 },
      ],
    });

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await screen.findByText("Яковлев Яков");
    expect(screen.getByText("Антонов Антон")).toBeInTheDocument();

    // Filter pills
    await user.click(screen.getByRole("button", { name: "С допуском" }));
    expect(screen.getByText("Яковлев Яков")).toBeInTheDocument();
    expect(screen.queryByText("Антонов Антон")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Недопуск" }));
    expect(screen.queryByText("Яковлев Яков")).not.toBeInTheDocument();
    expect(screen.getByText("Антонов Антон")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Все" }));

    // Sort by FIO
    await user.selectOptions(screen.getByLabelText("Сортировка ведомости"), "fio");
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByText("Антонов Антон")).toBeInTheDocument();

    // Search
    await user.type(screen.getByLabelText("Поиск по ФИО"), "Яковлев");
    expect(screen.getByText("Яковлев Яков")).toBeInTheDocument();
    expect(screen.queryByText("Антонов Антон")).not.toBeInTheDocument();
  });

  it("renders per-CTF competition analytics with context badges, 4 KPIs, compact task table, and participants subtab", async () => {
    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    // Tab counter shows number of competitions instead of task count
    const ctfTab = await screen.findByRole("tab", { name: /CTF-соревнования и First Blood/ });
    expect(within(ctfTab).getByText("2 CTF")).toBeInTheDocument();
    await user.click(ctfTab);

    // Top context card with selector and badges
    expect(screen.getByLabelText("Выбор CTF-соревнования")).toBeInTheDocument();
    expect(screen.getByText("Доступ: БИТ-21")).toBeInTheDocument();
    expect(screen.getByText("Активно")).toBeInTheDocument();
    expect(screen.getByText(/19\.12\.2026 · 09:45–10:45/)).toBeInTheDocument();

    // 4 KPI cards
    expect(screen.getByText("Решили хотя бы 1 задачу")).toBeInTheDocument();
    expect(screen.getByText("Средний балл (из макс.)")).toBeInTheDocument();
    expect(screen.getByText("Взято First Blood / Задач")).toBeInTheDocument();
    expect(screen.getAllByText("Неверных попыток").length).toBeGreaterThan(0);

    // Subtab 1: Задачи и First Blood (compact table, no card grid)
    expect(document.querySelector(".an-ctf-tasks-grid")).toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("WEB-001")).toBeInTheDocument();
    expect(screen.getByText("SQLi Basics")).toBeInTheDocument();
    expect(screen.getByText(/Иван Иванов/)).toBeInTheDocument();

    // Only-solved toggle is auto-enabled when >= 1 task is solved
    const onlySolvedToggle = screen.getByLabelText(
      /Только с решениями \/ First Blood \(1\)/,
    ) as HTMLInputElement;
    expect(onlySolvedToggle.checked).toBe(true);
    expect(screen.queryByText("RSA Easy")).not.toBeInTheDocument();

    // Unchecking reveals 0.0% task with dimmed zero values
    await user.click(onlySolvedToggle);
    expect(screen.getByText("RSA Easy")).toBeInTheDocument();
    expect(screen.getByText("CRY-001")).toBeInTheDocument();
    expect(screen.getByText("0.0%")).toHaveClass("an-num-zero");

    // Category filter chips
    await user.click(screen.getByRole("button", { name: /CRYPTO/ }));
    expect(screen.getByText("RSA Easy")).toBeInTheDocument();
    expect(screen.queryByText("SQLi Basics")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Все/ }));

    // Search by task code / First Blood name
    const taskSearch = screen.getByLabelText("Поиск по задачам CTF");
    await user.type(taskSearch, "WEB-001");
    expect(screen.getByText("SQLi Basics")).toBeInTheDocument();
    expect(screen.queryByText("RSA Easy")).not.toBeInTheDocument();

    // Subtab 2: Участники
    const participantsTab = screen.getByRole("tab", { name: /Участники/ });
    expect(within(participantsTab).getByText("1 / 2")).toBeInTheDocument();
    await user.click(participantsTab);

    expect(screen.getAllByText("2 / 3").length).toBeGreaterThan(0);
    expect(screen.getAllByText("200 / 300 (66.7%)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 ч 15 мин").length).toBeGreaterThan(0);

    // Inactive student is hidden by default
    expect(screen.queryByText("Неактивный Студент")).not.toBeInTheDocument();
    const hideInactiveToggle = screen.getByLabelText(
      /Скрыть не приступавших \(1\)/,
    ) as HTMLInputElement;
    expect(hideInactiveToggle.checked).toBe(true);

    // Toggle off to show inactive
    await user.click(hideInactiveToggle);
    expect(screen.getByText("Неактивный Студент")).toBeInTheDocument();

    // Expand per-student tasks inside selected CTF
    const detailsButtons = screen.getAllByRole("button", { name: /Задачи/i });
    await user.click(detailsButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByText(/Задачи студента «Иван Иванов» в CTF «Осенний CTF 2026»/),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText("30 мин").length).toBeGreaterThan(0);

    // Clicking student name opens StudentAnalyticsDrawer
    await user.click(screen.getByRole("button", { name: /Иван Иванов/ }));
    expect(
      await screen.findByRole("dialog", {
        name: "Индивидуальная карточка успеваемости студента",
      }),
    ).toBeInTheDocument();
  });

  it("reloads per-CTF analytics when switching competition and auto-disables only-solved toggle when 0 solves", async () => {
    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    const ctfTab = await screen.findByRole("tab", { name: /CTF-соревнования и First Blood/ });
    await user.click(ctfTab);

    const select = await screen.findByLabelText("Выбор CTF-соревнования");
    await user.selectOptions(select, "comp-2");

    await waitFor(() => {
      expect(analyticsApi.getCtfCompetitionAnalytics).toHaveBeenCalledWith(
        "comp-2",
        undefined,
        undefined,
      );
    });

    // comp-2 has 0 solved tasks, so toggle automatically turns OFF and task is visible
    const onlySolvedToggle = (await screen.findByLabelText(
      /Только с решениями \/ First Blood \(0\)/,
    )) as HTMLInputElement;
    expect(onlySolvedToggle.checked).toBe(false);
    expect(screen.getByText("RSA Easy")).toBeInTheDocument();

    // Switch to Participants subtab to verify status
    await user.click(screen.getByRole("tab", { name: /Участники/ }));
    expect(screen.getAllByText("Не успел").length).toBeGreaterThan(0);
  });

  it("auto-binds competition when group changes and shows Empty State with reset button when group has no CTF", async () => {
    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "grp-empty", name: "1-БИТ-999", streamId: "fl-1" } as any,
    ]);
    vi.mocked(analyticsApi.getCtfCompetitionAnalytics).mockImplementation(
      async (competitionId, groupId) => {
        if (groupId === "grp-empty") {
          return {
            totalCompetitionsCount: 2,
            competitions: [],
            selectedCompetitionId: null,
            selectedCompetition: null,
            students: [],
            tasks: [],
          };
        }
        return {
          totalCompetitionsCount: 2,
          competitions: [
            {
              id: competitionId || "comp-1",
              title: "Осенний CTF 2026",
              status: "ACTIVE",
              startDate: "2026-12-19T09:45:00",
              endDate: "2026-12-19T10:45:00",
              totalTasksCount: 1,
              maxScore: 100,
              participatedStudentsCount: 1,
              solvedStudentsCount: 1,
              avgScore: 100,
              totalStudentsCount: 1,
              visibilityScope: "ALL",
            },
          ],
          selectedCompetitionId: competitionId || "comp-1",
          selectedCompetition: {
            id: competitionId || "comp-1",
            title: "Осенний CTF 2026",
            status: "ACTIVE",
            startDate: "2026-12-19T09:45:00",
            endDate: "2026-12-19T10:45:00",
            totalTasksCount: 1,
            maxScore: 100,
            participatedStudentsCount: 1,
            solvedStudentsCount: 1,
            avgScore: 100,
            totalStudentsCount: 1,
            visibilityScope: "ALL",
          },
          students: [],
          tasks: [],
        };
      },
    );

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    const ctfTab = await screen.findByRole("tab", { name: /CTF-соревнования и First Blood/ });
    await user.click(ctfTab);

    // Select group with no bound competitions
    await user.selectOptions(screen.getByLabelText("Группа"), "grp-empty");

    await waitFor(() => {
      expect(analyticsApi.getCtfCompetitionAnalytics).toHaveBeenCalledWith(
        undefined,
        "grp-empty",
        undefined,
      );
    });

    expect(
      await screen.findByText("К выбранной группе не привязано CTF-соревнований"),
    ).toBeInTheDocument();

    // Reset filter button clears group and restores competitions
    await user.click(screen.getByRole("button", { name: "Сбросить фильтр / показать все" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Выбор CTF-соревнования")).toBeInTheDocument();
    });
  });

  it("displays tests tab with hide-inactive toggle and opens student drawer with internal tabs", async () => {
    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    const testsTab = await screen.findByRole("tab", { name: /Тесты и КТ/ });
    await user.click(testsTab);

    // Completed and in-progress tests shown; NOT_STARTED hidden by default
    expect(screen.getAllByText("25 мин").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3 мин (идёт)").length).toBeGreaterThan(0);
    expect(screen.queryByText("Тест 3 (не начат)")).not.toBeInTheDocument();

    const toggle = screen.getByLabelText(/Скрыть не приступавших \(1\)/);
    await user.click(toggle);
    expect(screen.getByText("Тест 3 (не начат)")).toBeInTheDocument();

    // Open drawer by clicking student row
    await user.click(screen.getAllByText("Иван Иванов")[0]);
    const drawer = await screen.findByRole("dialog", {
      name: "Индивидуальная карточка успеваемости студента",
    });

    // Opened on tests tab inside drawer
    expect(within(drawer).getAllByText("25 мин").length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText("3 мин (идёт)").length).toBeGreaterThan(0);

    // Switch drawer to Задания CTF tab and filter by comp-1
    const ctfInnerTab = within(drawer).getByRole("tab", { name: /Задания CTF \(2\)/ });
    await user.click(ctfInnerTab);

    const filterSelect = within(drawer).getByLabelText("Фильтр задач студента по CTF");
    await user.selectOptions(filterSelect, "comp-1");
    expect(within(drawer).getAllByText("SQLi Basics").length).toBeGreaterThan(0);
    expect(within(drawer).queryByText("RSA Easy")).not.toBeInTheDocument();
  });

  it("renders LR 1-8 4x2 cards with green highlight for accepted labs, supports prev/next navigation and Escape/backdrop close", async () => {
    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValueOnce({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 120,
        avgCtfScore: 150,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        avgLabPercent: 84,
        avgKtScore: 80,
        avgKtPercent: 80,
        avgCtfPercent: 100,
        avgSScore: 88,
        labAdmissionPercentage: 100,
        avgAttendancePercent: 95,
        grade5Count: 2,
        grade4Count: 0,
        grade3Count: 0,
        grade2Count: 0,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [
        baseStudent,
        { ...baseStudent, id: "stu-2", fio: "Пётр Петров", fullName: "Пётр Петров", sScore: 70 },
      ],
    });
    vi.mocked(gradebookApi.getGradebook).mockResolvedValueOnce([
      {
        studentId: "stu-1",
        rowNumber: 1,
        pairNumber: 1,
        fullName: "Иван Иванов",
        studentCode: null,
        groupId: "g-1",
        groupName: "БИТ-21",
        status: "ACTIVE",
        labs: {
          1: { labNumber: 1, score: 14, maxScore: 18, rawScore: 14, maxRawScore: 14, defenseScore: 0, maxDefenseScore: 4, penaltyCoefficient: 1, accepted: true },
          2: { labNumber: 2, score: 0, maxScore: 18, rawScore: 0, maxRawScore: 14, defenseScore: 0, maxDefenseScore: 4, penaltyCoefficient: 1, accepted: false },
        },
        totalLab: 14,
        acceptedLabsCount: 1,
        isEligible: false,
        lPercent: 10,
        kt1: 15,
        kt2: 0,
        kt3: 0,
        kt4: 0,
        totalKt: 15,
        kPercent: 15,
        totalPoints: 29,
        ctfScore: 0,
        ctfCoeff: 0,
        cPercent: 0,
        token: "TOK-1",
        sScore: 88,
        examScore: null,
        recommendedGrade: 5,
        grade: 5,
      },
    ]);

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(await screen.findByText("Иван Иванов"));
    const drawer = await screen.findByRole("dialog");

    expect(within(drawer).getByText("ЛР 1").closest(".an-lr-tile")).toHaveClass("done");
    expect(within(drawer).getByText("ЛР 2").closest(".an-lr-tile")).not.toHaveClass("done");
    expect(within(drawer).getByText("КТ 1").closest(".an-lr-tile")).toHaveClass("done");

    // Next / prev student navigation
    await user.click(within(drawer).getByRole("button", { name: "Следующий студент" }));
    expect(within(drawer).getByRole("heading", { name: "Пётр Петров" })).toBeInTheDocument();

    await user.click(within(drawer).getByRole("button", { name: "Предыдущий студент" }));
    expect(within(drawer).getByRole("heading", { name: "Иван Иванов" })).toBeInTheDocument();

    // Close by Escape
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Reopen and close by backdrop click
    await user.click(screen.getByText("Иван Иванов"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByTestId("student-drawer-backdrop"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("displays CTF norm range when students belong to groups with different norms", async () => {
    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValueOnce({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 120,
        avgCtfScore: 60,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        avgLabPercent: 84,
        avgKtScore: 80,
        avgKtPercent: 80,
        avgCtfPercent: 90,
        avgSScore: 88,
        labAdmissionPercentage: 100,
        avgAttendancePercent: 95,
        grade5Count: 2,
        grade4Count: 0,
        grade3Count: 0,
        grade2Count: 0,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [
        { ...baseStudent, id: "stu-1", ctfNorm: 40 },
        { ...baseStudent, id: "stu-2", fio: "Пётр Петров", fullName: "Пётр Петров", ctfNorm: 80 },
      ],
    });

    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Практикум CTF (норма 40–80)")).toBeInTheDocument();
    });
  });

  it("renders PENDING_REVIEW status badge and dash score in tests drawer tab", async () => {
    vi.mocked(analyticsApi.getStudentTestAnalytics).mockResolvedValue([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        testId: "test-pending",
        testTitle: "КТ с текстом",
        status: "PENDING_REVIEW",
        score: 0,
        maxScore: 25,
        percentage: 0,
        passingScore: 50,
        date: "2026-12-19T10:15:00Z",
        startedAt: "2026-12-19T10:00:00Z",
        completedAt: "2026-12-19T10:15:00Z",
        durationSeconds: 900,
      },
    ]);

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(await screen.findByText("Иван Иванов"));
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("tab", { name: /Тесты \(1\)/ }));

    expect(within(drawer).getAllByText("КТ с текстом").length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText("На проверке").length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("opens matching student drawer from URL ?search= query and updates on navigation", async () => {
    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValue({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 120,
        avgCtfScore: 150,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        avgLabPercent: 84,
        avgKtScore: 80,
        avgKtPercent: 80,
        avgCtfPercent: 100,
        avgSScore: 88,
        labAdmissionPercentage: 100,
        avgAttendancePercent: 95,
        grade5Count: 2,
        grade4Count: 0,
        grade3Count: 0,
        grade2Count: 0,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [
        baseStudent,
        {
          ...baseStudent,
          id: "stu-2",
          fullName: "Васильченко Анна Николаевна",
          fio: "Васильченко Анна Николаевна",
          pairNumber: 2,
          groupName: "БИТ-22",
          sScore: 92,
        },
      ],
    });

    const Harness = () => {
      const navigate = useNavigate();
      return (
        <>
          <button
            type="button"
            onClick={() =>
              navigate("/admin/analytics?search=%D0%98%D0%B2%D0%B0%D0%BD%20%D0%98%D0%B2%D0%B0%D0%BD%D0%BE%D0%B2")
            }
          >
            Перейти к Иванову
          </button>
          <AdminAnalyticsPage />
        </>
      );
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          "/admin/analytics?search=%20%D0%B2%D0%B0%D1%81%D0%B8%D0%BB%D1%8C%D1%87%D0%B5%D0%BD%D0%BA%D0%BE%20%20%D0%B0%D0%BD%D0%BD%D0%B0%20",
        ]}
      >
        <Harness />
      </MemoryRouter>,
    );

    const drawer = await screen.findByRole("dialog");
    expect(
      within(drawer).getByRole("heading", { name: "Васильченко Анна Николаевна" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Перейти к Иванову" }));
    await waitFor(() => {
      expect(within(drawer).getByRole("heading", { name: "Иван Иванов" })).toBeInTheDocument();
    });
  });

  it("filters competitions in drawer by accessibleCompetitionIds", async () => {
    vi.mocked(analyticsApi.getGroupAnalytics).mockResolvedValueOnce({
      metrics: {
        maxLabScore: 143,
        maxCtfScore: 300,
        avgLabScore: 120,
        avgCtfScore: 200,
        admissionPercentage: 100,
        blockedOrDisqualifiedCount: 0,
        maxKtScore: 100,
        ctfNorm: 40,
      },
      students: [
        { ...baseStudent, id: "stu-1", groupName: "3-ИАИТ-104", accessibleCompetitionIds: ["comp-1"] },
      ],
    });
    vi.mocked(analyticsApi.getStudentChallengeAnalytics).mockResolvedValueOnce([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "3-ИАИТ-104",
        challengeId: "task-1",
        challengeName: "SQLi Basics",
        category: "WEB",
        maxScore: 100,
        solved: true,
        scoreAwarded: 100,
        attemptsCount: 2,
        date: "2026-12-08T10:30:00Z",
        competitionIds: ["comp-1"],
        competitionTitles: ["Осенний CTF 2026"],
        startedAt: "2026-12-08T10:00:00Z",
        solvedAt: "2026-12-08T10:30:00Z",
        durationSeconds: 1800,
      },
    ]);

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(await screen.findByText("Иван Иванов"));
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("tab", { name: /Задания CTF \(1\)/ }));

    expect(within(drawer).getByText(/Показаны соревнования группы 3-ИАИТ-104 \(1 из 2\)/)).toBeInTheDocument();
    const filterSelect = within(drawer).getByLabelText("Фильтр задач студента по CTF");
    expect(within(filterSelect).getByRole("option", { name: "Осенний CTF 2026" })).toBeInTheDocument();
    expect(within(filterSelect).queryByRole("option", { name: "Зимний CTF 2026" })).not.toBeInTheDocument();
  });

  it("supports status, category, search filters and sorting in Задания CTF drawer tab", async () => {
    vi.mocked(analyticsApi.getStudentChallengeAnalytics).mockResolvedValueOnce([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        challengeId: "t-solved",
        challengeName: "WEB-001",
        category: "Web",
        maxScore: 100,
        solved: true,
        scoreAwarded: 100,
        attemptsCount: 1,
        date: "2026-12-08T10:30:00Z",
        competitionIds: ["comp-1"],
        competitionTitles: ["Осенний CTF 2026"],
        startedAt: "2026-12-08T10:00:00Z",
        solvedAt: "2026-12-08T10:30:00Z",
        durationSeconds: 1800,
      },
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        challengeId: "t-wrong",
        challengeName: "REC-001",
        category: "Recon",
        maxScore: 50,
        solved: false,
        scoreAwarded: 0,
        attemptsCount: 3,
        date: "2026-12-08T11:00:00Z",
        competitionIds: ["comp-1"],
        competitionTitles: ["Осенний CTF 2026"],
        startedAt: "2026-12-08T10:45:00Z",
        solvedAt: "-",
        durationSeconds: null,
      },
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        challengeId: "t-idle",
        challengeName: "LIN-002",
        category: "Linux",
        maxScore: 10,
        solved: false,
        scoreAwarded: 0,
        attemptsCount: 0,
        date: "-",
        competitionIds: ["comp-1"],
        competitionTitles: ["Осенний CTF 2026"],
        startedAt: "-",
        solvedAt: "-",
        durationSeconds: null,
      },
    ]);

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(await screen.findByText("Иван Иванов"));
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("tab", { name: /Задания CTF \(3\)/ }));

    // Status filter: С ошибками
    await user.click(within(drawer).getByRole("button", { name: /С ошибками \(1\)/ }));
    expect(within(drawer).getByText("REC-001")).toBeInTheDocument();
    expect(within(drawer).queryByText("WEB-001")).not.toBeInTheDocument();
    expect(within(drawer).queryByText("LIN-002")).not.toBeInTheDocument();

    // Status filter: Не приступал
    await user.click(within(drawer).getByRole("button", { name: /Не приступал \(1\)/ }));
    expect(within(drawer).getByText("LIN-002")).toBeInTheDocument();
    expect(within(drawer).queryByText("REC-001")).not.toBeInTheDocument();

    // Reset to Все, filter by category
    await user.click(within(drawer).getByRole("button", { name: /Все \(3\)/ }));
    await user.selectOptions(within(drawer).getByLabelText("Фильтр задач по категории"), "Web");
    expect(within(drawer).getByText("WEB-001")).toBeInTheDocument();
    expect(within(drawer).queryByText("REC-001")).not.toBeInTheDocument();

    // Reset category, sort by category
    await user.selectOptions(within(drawer).getByLabelText("Фильтр задач по категории"), "");
    await user.selectOptions(within(drawer).getByLabelText("Сортировка заданий CTF"), "category");
    const cards = within(drawer).getAllByRole("article");
    expect(within(cards[0]).getByText("LIN-002")).toBeInTheDocument();
    expect(within(cards[1]).getByText("REC-001")).toBeInTheDocument();
    expect(within(cards[2]).getByText("WEB-001")).toBeInTheDocument();

    // Search
    await user.type(within(drawer).getByLabelText("Поиск задания CTF"), "REC-001");
    expect(within(drawer).getByText("REC-001")).toBeInTheDocument();
    expect(within(drawer).queryByText("WEB-001")).not.toBeInTheDocument();
  });

  it("renders Attempts tab inside drawer with filtering, signals toggle, task jump, and retry on error", async () => {
    const sampleAttempts: AdminStudentAttempt[] = [
      {
        id: "att-1",
        taskId: "task-1",
        taskTitle: "SQLi Basics",
        taskCategory: "WEB",
        competitionId: "comp-1",
        competitionTitle: "Осенний CTF 2026",
        submittedFlag: "CTF{stage}",
        isCorrect: true,
        scoreAwarded: 100,
        submittedAt: "2026-12-19T10:22:56Z",
        signals: [],
      },
      {
        id: "att-2",
        taskId: "task-2",
        taskTitle: "RSA Easy",
        taskCategory: "CRYPTO",
        competitionId: "comp-2",
        competitionTitle: "Зимний CTF 2026",
        submittedFlag: "CTF{db2}",
        isCorrect: false,
        scoreAwarded: 0,
        submittedAt: "2026-12-19T10:21:28Z",
        signals: ["Совпадение неверного флага с другим студентом"],
      },
    ];
    vi.mocked(studentsApi.getStudentAttempts).mockResolvedValue(sampleAttempts);

    const user = userEvent.setup();
    render(<AdminAnalyticsPage />);

    await user.click(await screen.findByText("Иван Иванов"));
    const drawer = await screen.findByRole("dialog");

    await waitFor(() => {
      expect(studentsApi.getStudentAttempts).toHaveBeenCalledWith("stu-1", { limit: 500 });
    });

    // Jump directly from Задания CTF card to its attempts
    await user.click(within(drawer).getByRole("tab", { name: /Задания CTF \(2\)/ }));
    await waitFor(() => {
      expect(within(drawer).getByRole("tab", { name: /Попытки \(2\)/ })).toBeInTheDocument();
    });

    await user.click(within(drawer).getByRole("button", { name: /Попытки \(2\)/ }));
    expect(within(drawer).getByText(/Фильтр по задаче:/)).toBeInTheDocument();
    expect(within(drawer).getByText("CTF{stage}")).toBeInTheDocument();
    expect(within(drawer).queryByText("CTF{db2}")).not.toBeInTheDocument();

    // Reset task filter
    await user.click(within(drawer).getByRole("button", { name: "Сбросить" }));
    expect(within(drawer).getByText("CTF{db2}")).toBeInTheDocument();

    // Result filter: Неверно
    await user.click(within(drawer).getByRole("button", { name: "Неверно" }));
    expect(within(drawer).getByText("CTF{db2}")).toBeInTheDocument();
    expect(within(drawer).queryByText("CTF{stage}")).not.toBeInTheDocument();

    // Back to Все and toggle Signals only
    await user.click(within(drawer).getByRole("button", { name: "Все" }));
    await user.click(within(drawer).getByRole("button", { name: /Сигналов: 1/ }));
    expect(within(drawer).getByText("CTF{db2}")).toBeInTheDocument();
    expect(within(drawer).queryByText("CTF{stage}")).not.toBeInTheDocument();

    // Turn off signals filter and search by flag
    await user.click(within(drawer).getByRole("button", { name: /Сигналов: 1/ }));
    await user.type(within(drawer).getByLabelText("Поиск по заданию или флагу"), "stage");
    expect(within(drawer).getByText("CTF{stage}")).toBeInTheDocument();
    expect(within(drawer).queryByText("CTF{db2}")).not.toBeInTheDocument();

    // Error handling and retry
    vi.mocked(studentsApi.getStudentAttempts)
      .mockRejectedValueOnce(new Error("Ошибка сети"))
      .mockResolvedValueOnce(sampleAttempts);
    await user.click(within(drawer).getByRole("button", { name: "Обновить" }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("Ошибка сети");
    await user.click(within(drawer).getByRole("button", { name: "Повторить" }));
    await waitFor(() => {
      expect(within(drawer).getByText("CTF{stage}")).toBeInTheDocument();
    });
  });
});
