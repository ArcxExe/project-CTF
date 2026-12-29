import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyticsApi } from "@/shared/api/services/analytics";
import { gradebookApi } from "@/shared/api/services/gradebook";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { AdminAnalyticsPage } from "./AdminAnalyticsPage";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/analytics");
vi.mock("@/shared/api/services/gradebook");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");

describe("AdminAnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([]);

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
      students: [
        {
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
        },
      ],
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
        competitions: [
          {
            id: "comp-1",
            title: "Осенний CTF 2026",
            status: "ACTIVE",
            startDate: "2026-12-08T09:00:00Z",
            endDate: null,
            totalTasksCount: 3,
            maxScore: 300,
            participatedStudentsCount: 1,
            solvedStudentsCount: 1,
            avgScore: 200,
          },
          {
            id: "comp-2",
            title: "Зимний CTF 2026",
            status: "COMPLETED",
            startDate: "2026-12-01T09:00:00Z",
            endDate: "2026-12-02T18:00:00Z",
            totalTasksCount: 1,
            maxScore: 200,
            participatedStudentsCount: 1,
            solvedStudentsCount: 0,
            avgScore: 0,
          },
        ],
        selectedCompetitionId: selectedId,
        selectedCompetition: {
          id: selectedId,
          title: isSecond ? "Зимний CTF 2026" : "Осенний CTF 2026",
          status: isSecond ? "COMPLETED" : "ACTIVE",
          startDate: isSecond ? "2026-12-01T09:00:00Z" : "2026-12-08T09:00:00Z",
          endDate: isSecond ? "2026-12-02T18:00:00Z" : null,
          totalTasksCount: isSecond ? 1 : 3,
          maxScore: isSecond ? 200 : 300,
          participatedStudentsCount: 1,
          solvedStudentsCount: isSecond ? 0 : 1,
          avgScore: isSecond ? 0 : 200,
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
            ],
        tasks: [
          {
            challengeId: "task-1",
            challengeName: "SQLi Basics",
            category: "WEB",
            maxScore: 100,
            solvedCount: 1,
            totalStudentsCount: 1,
            solvePercentage: 100,
            firstBloodStudentName: "Иван Иванов",
            firstBloodTime: "2026-12-08T09:45:00Z",
            incorrectAttempts: 1,
            avgSolveDurationSeconds: 1800,
          },
        ],
      };
    });
  });

  it("renders per-CTF competition analytics with solved counts, scores, and solving duration", async () => {
    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Аналитика по CTF-соревнованиям")).toBeInTheDocument();
    });

    expect(screen.getAllByText("2 / 3").length).toBeGreaterThan(0);
    expect(screen.getAllByText("200 / 300 (66.7%)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 ч 15 мин").length).toBeGreaterThan(0);

    // Expand per-student tasks inside selected CTF
    const detailsButtons = screen.getAllByRole("button", { name: /Задачи/i });
    await userEvent.click(detailsButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByText(/Задачи студента «Иван Иванов» в CTF «Осенний CTF 2026»/),
      ).toBeInTheDocument();
    });
    expect(screen.getAllByText("30 мин").length).toBeGreaterThan(0);
  });

  it("reloads per-CTF analytics when switching competition", async () => {
    render(<AdminAnalyticsPage />);

    const select = await screen.findByLabelText("Выбор CTF-соревнования");
    await userEvent.selectOptions(select, "comp-2");

    await waitFor(() => {
      expect(analyticsApi.getCtfCompetitionAnalytics).toHaveBeenCalledWith(
        "comp-2",
        undefined,
        undefined,
      );
    });
    expect(screen.getAllByText("Не успел").length).toBeGreaterThan(0);
  });

  it("renders 'В процессе' in CTF analytics for an active competition student with IN_PROGRESS status", async () => {
    vi.mocked(analyticsApi.getCtfCompetitionAnalytics).mockResolvedValueOnce({
      competitions: [
        {
          id: "comp-1",
          title: "Осенний CTF 2026",
          status: "ACTIVE",
          startDate: "2026-12-08T09:00:00Z",
          endDate: null,
          totalTasksCount: 3,
          maxScore: 300,
          participatedStudentsCount: 1,
          solvedStudentsCount: 0,
          avgScore: 0,
        },
      ],
      selectedCompetitionId: "comp-1",
      selectedCompetition: {
        id: "comp-1",
        title: "Осенний CTF 2026",
        status: "ACTIVE",
        startDate: "2026-12-08T09:00:00Z",
        endDate: null,
        totalTasksCount: 3,
        maxScore: 300,
        participatedStudentsCount: 1,
        solvedStudentsCount: 0,
        avgScore: 0,
      },
      students: [
        {
          studentId: "stu-1",
          studentName: "Иван Иванов",
          groupName: "БИТ-21",
          status: "IN_PROGRESS",
          solvedTasksCount: 0,
          totalTasksCount: 3,
          scoreAwarded: 0,
          maxScore: 300,
          percentage: 0,
          attemptsCount: 2,
          incorrectAttempts: 2,
          startedAt: "2026-12-08T14:42:40Z",
          lastSolvedAt: "-",
          durationSeconds: null,
          tasks: [],
        },
      ],
      tasks: [],
    });

    render(<AdminAnalyticsPage />);

    const ctfHeading = await screen.findByText("Аналитика по CTF-соревнованиям");
    const ctfCard = ctfHeading.closest("section") ?? ctfHeading.parentElement?.parentElement?.parentElement;
    expect(ctfCard).not.toBeNull();
    expect(within(ctfCard as HTMLElement).getAllByText("В процессе").length).toBeGreaterThan(0);
  });

  it("displays start, completion, and duration for tests and CTF filter in individual student card", async () => {
    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Прохождение тестов и КТ студентами")).toBeInTheDocument();
    });

    // Bottom tests table shows formatted durations (25 мин for COMPLETED, 3 мин (идёт) for IN_PROGRESS)
    expect(screen.getAllByText("25 мин").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3 мин (идёт)").length).toBeGreaterThan(0);

    // Switch individual student card to Тесты tab
    const studentCard = document.getElementById("detailed-student-analytics");
    expect(studentCard).not.toBeNull();

    const testsTab = within(studentCard!).getByRole("tab", { name: /Тесты \(2\)/ });
    await userEvent.click(testsTab);
    expect(within(studentCard!).getAllByText("25 мин").length).toBeGreaterThan(0);
    expect(within(studentCard!).getAllByText("3 мин (идёт)").length).toBeGreaterThan(0);

    // Switch individual student card to Задания CTF tab and filter by comp-1
    const ctfTab = within(studentCard!).getByRole("tab", { name: /Задания CTF \(2\)/ });
    await userEvent.click(ctfTab);

    const filterSelect = within(studentCard!).getByLabelText("Фильтр задач студента по CTF");
    await userEvent.selectOptions(filterSelect, "comp-1");

    expect(within(studentCard!).getAllByText("SQLi Basics").length).toBeGreaterThan(0);
    expect(within(studentCard!).queryByText("RSA Easy")).not.toBeInTheDocument();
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
        {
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
          ctfScore: 40,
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
          ctfNorm: 40,
        },
        {
          id: "stu-2",
          fullName: "Пётр Петров",
          fio: "Пётр Петров",
          pairNumber: 2,
          groupName: "БИТ-22",
          status: "ACTIVE",
          labScore: 120,
          exactLabScore: 120,
          acceptedLabsCount: 8,
          isEligible: true,
          lPercent: 84,
          ktScore: 80,
          kPercent: 80,
          totalPoints: 200,
          ctfScore: 80,
          ctfCoeff: 1,
          cPercent: 100,
          token: "TOK-2",
          v1: 84,
          v2: 100,
          totalScore: 88,
          totalScore100: 88,
          sScore: 88,
          recommendedGrade: "5",
          numericGrade: 5,
          attendancePercent: 95,
          ctfNorm: 80,
        },
      ],
    });

    render(<AdminAnalyticsPage />);

    await waitFor(() => {
      expect(screen.getByText("Практикум CTF (норма 40–80)")).toBeInTheDocument();
    });
  });

  it("renders PENDING_REVIEW status badge and dash score in tests analytics tab", async () => {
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

    await waitFor(() => {
      expect(screen.getByText("Прохождение тестов и КТ студентами")).toBeInTheDocument();
    });

    const studentCard = document.getElementById("detailed-student-analytics");
    expect(studentCard).not.toBeNull();
    const testsTab = within(studentCard!).getByRole("tab", { name: /Тесты \(1\)/ });
    await user.click(testsTab);

    expect(within(studentCard!).getAllByText("КТ с текстом").length).toBeGreaterThan(0);
    expect(within(studentCard!).getAllByText("На проверке").length).toBeGreaterThan(0);
    expect(within(studentCard!).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("selects matching student, filters tables, and scrolls to card from URL ?search= query", async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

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
        {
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
        },
        {
          id: "stu-2",
          fullName: "Васильченко Анна Николаевна",
          fio: "Васильченко Анна Николаевна",
          pairNumber: 2,
          groupName: "БИТ-22",
          status: "ACTIVE",
          labScore: 130,
          exactLabScore: 130,
          acceptedLabsCount: 8,
          isEligible: true,
          lPercent: 90,
          ktScore: 85,
          kPercent: 85,
          totalPoints: 215,
          ctfScore: 100,
          ctfCoeff: 1,
          cPercent: 100,
          token: "TOK-2",
          v1: 90,
          v2: 100,
          totalScore: 92,
          totalScore100: 92,
          sScore: 92,
          recommendedGrade: "5",
          numericGrade: 5,
          attendancePercent: 98,
        },
      ],
    });

    vi.mocked(analyticsApi.getStudentTestAnalytics).mockResolvedValueOnce([
      {
        studentId: "stu-1",
        studentName: "Иван Иванов",
        groupName: "БИТ-21",
        testId: "test-1",
        testTitle: "КТ Иванова",
        status: "COMPLETED",
        score: 40,
        maxScore: 50,
        percentage: 80,
        passingScore: 50,
        date: "2026-12-08T10:25:00Z",
      },
      {
        studentId: "stu-2",
        studentName: "Васильченко Анна Николаевна",
        groupName: "БИТ-22",
        testId: "test-2",
        testTitle: "КТ Васильченко",
        status: "COMPLETED",
        score: 50,
        maxScore: 50,
        percentage: 100,
        passingScore: 50,
        date: "2026-12-08T10:25:00Z",
      },
    ]);

    vi.mocked(analyticsApi.getCtfCompetitionAnalytics).mockResolvedValueOnce({
      competitions: [
        {
          id: "comp-1",
          title: "Осенний CTF 2026",
          status: "ACTIVE",
          startDate: "2026-12-08T09:00:00Z",
          endDate: null,
          totalTasksCount: 3,
          maxScore: 300,
          participatedStudentsCount: 2,
          solvedStudentsCount: 2,
          avgScore: 150,
        },
      ],
      selectedCompetitionId: "comp-1",
      selectedCompetition: {
        id: "comp-1",
        title: "Осенний CTF 2026",
        status: "ACTIVE",
        startDate: "2026-12-08T09:00:00Z",
        endDate: null,
        totalTasksCount: 3,
        maxScore: 300,
        participatedStudentsCount: 2,
        solvedStudentsCount: 2,
        avgScore: 150,
      },
      students: [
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
          attemptsCount: 2,
          incorrectAttempts: 0,
          startedAt: "2026-12-08T09:15:00Z",
          lastSolvedAt: "2026-12-08T10:30:00Z",
          durationSeconds: 1800,
          tasks: [],
        },
        {
          studentId: "stu-2",
          studentName: "Васильченко Анна Николаевна",
          groupName: "БИТ-22",
          status: "COMPLETED",
          solvedTasksCount: 3,
          totalTasksCount: 3,
          scoreAwarded: 300,
          maxScore: 300,
          percentage: 100,
          attemptsCount: 3,
          incorrectAttempts: 0,
          startedAt: "2026-12-08T09:15:00Z",
          lastSolvedAt: "2026-12-08T10:00:00Z",
          durationSeconds: 2700,
          tasks: [],
        },
      ],
      tasks: [],
    });

    const query = encodeURIComponent("Васильченко Анна Николаевна");
    render(
      <MemoryRouter initialEntries={[`/admin/analytics?search=${query}`]}>
        <AdminAnalyticsPage />
      </MemoryRouter>,
    );

    const studentCard = await waitFor(() => {
      const el = document.getElementById("detailed-student-analytics");
      expect(el).not.toBeNull();
      return el!;
    });

    expect(
      within(studentCard).getByRole("heading", { name: "Васильченко Анна Николаевна" }),
    ).toBeInTheDocument();

    const studentSelect = within(studentCard).getByLabelText(
      /Выберите студента для просмотра детальной истории/i,
    ) as HTMLSelectElement;
    expect(studentSelect.value).toBe("stu-2");

    expect(scrollIntoViewMock).toHaveBeenCalled();

    const testsSearchInput = screen.getByLabelText("Поиск по студенту или тесту") as HTMLInputElement;
    expect(testsSearchInput.value).toBe("Васильченко Анна Николаевна");
    expect(screen.getAllByText("КТ Васильченко").length).toBeGreaterThan(0);
    expect(screen.queryByText("КТ Иванова")).not.toBeInTheDocument();

    const ctfSearchInput = screen.getByLabelText("Поиск студента в CTF") as HTMLInputElement;
    expect(ctfSearchInput.value).toBe("Васильченко Анна Николаевна");
    const ctfHeading = screen.getByText("Аналитика по CTF-соревнованиям");
    const ctfCard = ctfHeading.closest("section") ?? ctfHeading.parentElement?.parentElement?.parentElement;
    expect(within(ctfCard as HTMLElement).queryByText("Иван Иванов")).not.toBeInTheDocument();
  });

  it("updates selected student when URL ?search= changes and preserves manual override", async () => {
    Element.prototype.scrollIntoView = vi.fn();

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
        {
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
        },
        {
          id: "stu-2",
          fullName: "Васильченко Анна Николаевна",
          fio: "Васильченко Анна Николаевна",
          pairNumber: 2,
          groupName: "БИТ-22",
          status: "ACTIVE",
          labScore: 130,
          exactLabScore: 130,
          acceptedLabsCount: 8,
          isEligible: true,
          lPercent: 90,
          ktScore: 85,
          kPercent: 85,
          totalPoints: 215,
          ctfScore: 100,
          ctfCoeff: 1,
          cPercent: 100,
          token: "TOK-2",
          v1: 90,
          v2: 100,
          totalScore: 92,
          totalScore100: 92,
          sScore: 92,
          recommendedGrade: "5",
          numericGrade: 5,
          attendancePercent: 98,
        },
      ],
    });

    const Harness = () => {
      const navigate = useNavigate();
      return (
        <>
          <button
            type="button"
            onClick={() => navigate("/admin/analytics?search=%D0%98%D0%B2%D0%B0%D0%BD%20%D0%98%D0%B2%D0%B0%D0%BD%D0%BE%D0%B2")}
          >
            Перейти к Иванову
          </button>
          <AdminAnalyticsPage />
        </>
      );
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/admin/analytics?search=%20%D0%B2%D0%B0%D1%81%D0%B8%D0%BB%D1%8C%D1%87%D0%B5%D0%BD%D0%BA%D0%BE%20%20%D0%B0%D0%BD%D0%BD%D0%B0%20"]}>
        <Harness />
      </MemoryRouter>,
    );

    const studentCard = await waitFor(() => {
      const el = document.getElementById("detailed-student-analytics");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(
      within(studentCard).getByRole("heading", { name: "Васильченко Анна Николаевна" }),
    ).toBeInTheDocument();

    // Manual override stays active
    const studentSelect = within(studentCard).getByLabelText(
      /Выберите студента для просмотра детальной истории/i,
    );
    await user.selectOptions(studentSelect, "stu-1");
    expect(within(studentCard).getByRole("heading", { name: "Иван Иванов" })).toBeInTheDocument();

    // Select stu-2 again, then navigate to Иванов via URL query
    await user.selectOptions(studentSelect, "stu-2");
    await user.click(screen.getByRole("button", { name: "Перейти к Иванову" }));
    await waitFor(() => {
      expect(within(studentCard).getByRole("heading", { name: "Иван Иванов" })).toBeInTheDocument();
    });
  });
});
