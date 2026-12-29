import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { attemptsApi } from "@/shared/api/services/attempts";
import { attendanceApi } from "@/shared/api/services/attendance";
import { challengesApi } from "@/shared/api/services/challenges";
import { competitionsApi } from "@/shared/api/services/competitions";
import { gradebookApi } from "@/shared/api/services/gradebook";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import { testsApi } from "@/shared/api/services/tests";
import { ParticipantCtfPage } from "./ParticipantCtfPage";
import { ParticipantTaskPage, ParticipantTestPage } from "./ParticipantPages";
import { ParticipantProfilePage } from "./ParticipantProfilePage";

vi.mock("@/shared/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/client")>();
  return {
    ...actual,
    connectSseStream: vi.fn(() => vi.fn()),
  };
});

vi.mock("@/shared/api/services/challenges", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/challenges")>();
  return {
    ...actual,
    challengesApi: {
      ...actual.challengesApi,
      getById: vi.fn(),
      submitFlag: vi.fn(),
    },
  };
});

vi.mock("@/shared/api/services/attempts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/attempts")>();
  return {
    ...actual,
    attemptsApi: {
      ...actual.attemptsApi,
      getHistory: vi.fn(),
      getSubmitStatus: vi.fn(),
    },
  };
});

vi.mock("@/shared/api/services/tests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/tests")>();
  return {
    ...actual,
    testsApi: {
      ...actual.testsApi,
      getPublished: vi.fn(),
      getAttempts: vi.fn(),
    },
  };
});

vi.mock("@/shared/api/services/leaderboard", () => ({
  leaderboardApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/gradebook", () => ({
  gradebookApi: {
    getMyGradebookRow: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/attendance", () => ({
  attendanceApi: {
    getMyAttendance: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/competitions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/competitions")>();
  return {
    ...actual,
    competitionsApi: {
      ...actual.competitionsApi,
      getAll: vi.fn(),
    },
  };
});

describe("Student UX Stage 1 improvements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ items: [] });
    useAuthStore.setState({
      currentUser: {
        id: "u1",
        username: "student1",
        email: "student1@example.com",
        fullName: "Иванов Иван",
        role: "participant",
        status: "active",
      } as never,
    });
  });

  describe("ParticipantTestPage empty state copy", () => {
    it("shows student-friendly empty text without admin-only instructions", async () => {
      vi.mocked(testsApi.getPublished).mockResolvedValue([]);
      vi.mocked(testsApi.getAttempts).mockResolvedValue([]);

      render(
        <MemoryRouter>
          <ParticipantTestPage />
        </MemoryRouter>,
      );

      expect(await screen.findByText(/Сейчас нет доступных тестов/i)).toBeInTheDocument();
      expect(screen.queryByText(/админке/i)).not.toBeInTheDocument();
    });
  });

  describe("ParticipantTaskPage", () => {
    it("renders back link preserving ?ctf=, localized points & difficulty, disabled empty flag button, and hides file upload for FLAG tasks", async () => {
      const user = userEvent.setup();
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "task-1",
        title: "SQL Injection 101",
        description: "Find the flag",
        category: "Web",
        difficulty: "easy",
        baseScore: 100,
        points: 100,
        taskType: "FLAG",
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(attemptsApi.getSubmitStatus).mockResolvedValue({
        remainingAttemptsMinute: 4,
        maxAttemptsMinute: 5,
        remainingAttemptsHour: 24,
        maxAttemptsHour: 25,
        retryAfterSeconds: 0,
      });

      render(
        <MemoryRouter initialEntries={["/participant/tasks/task-1?ctf=comp-42"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("SQL Injection 101")).toBeInTheDocument();
      expect(
        await screen.findByText(/Осталось попыток: 4 из 5 за минуту · 24 из 25 за час/),
      ).toBeInTheDocument();
      const backLink = screen.getByRole("link", { name: "← К списку CTF" });
      expect(backLink).toHaveAttribute("href", "/participant/ctf?ctf=comp-42");

      expect(screen.getByText("Лёгкая")).toBeInTheDocument();
      expect(screen.getByText("100 б.")).toBeInTheDocument();
      expect(screen.queryByText(/pts/i)).not.toBeInTheDocument();

      // File upload section must be hidden for FLAG-only tasks
      expect(screen.queryByText("Загрузка файла решения")).not.toBeInTheDocument();

      // Submit button disabled for empty or whitespace-only flag
      const submitBtn = screen.getByRole("button", { name: "Отправить флаг" });
      expect(submitBtn).toBeDisabled();

      const flagInput = screen.getByPlaceholderText("CTF{...}");
      await user.type(flagInput, "   ");
      expect(submitBtn).toBeDisabled();

      await user.type(flagInput, "CTF{test}");
      expect(submitBtn).toBeEnabled();
    });

    it("does not render file upload UI and shows flag submission even for legacy FILE_UPLOAD tasks", async () => {
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "task-file",
        title: "Отчёт по анализу",
        description: "Старая задача",
        category: "Forensics",
        difficulty: "hard",
        baseScore: 200,
        points: 200,
        taskType: "FILE_UPLOAD",
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);

      render(
        <MemoryRouter initialEntries={["/participant/tasks/task-file"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Отчёт по анализу")).toBeInTheDocument();
      expect(screen.getByText("Сложная")).toBeInTheDocument();
      expect(screen.queryByText("Загрузка файла решения")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Отправить файл" })).not.toBeInTheDocument();
      expect(screen.getByText("Отправка флага")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("CTF{...}")).toBeInTheDocument();
    });

    it("updates document.title, renders sibling prev/next links preserving query params, keeps flag on wrong submit, and extracts attachment filename", async () => {
      const user = userEvent.setup();
      const prevTitle = document.title;
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "t-2",
        title: "Second Task",
        description: "Find flag",
        category: "Web",
        difficulty: "medium",
        baseScore: 100,
        points: 100,
        taskType: "FLAG",
        attachments: ["https://cdn.example.com/files/challenge_archive.zip?token=123"],
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(competitionsApi.getAll).mockResolvedValue([
        {
          id: "comp-7",
          title: "Main CTF",
          description: "",
          status: "active",
          startsAt: "2026-01-01T00:00:00Z",
          endsAt: null,
          ratingVisible: true,
          promoCodesEnabled: true,
          sumTestPoints: false,
          leaderboardHidden: false,
          hiddenStudentIds: [],
          tasks: [
            {
              id: "t-1",
              title: "First Task",
              description: "",
              category: "Web",
              difficulty: "easy",
              baseScore: 50,
              points: 50,
              createdAt: "2026-12-01T10:00:00Z",
            },
            {
              id: "t-2",
              title: "Second Task",
              description: "",
              category: "Web",
              difficulty: "medium",
              baseScore: 100,
              points: 100,
              createdAt: "2026-12-01T10:00:00Z",
            },
            {
              id: "t-3",
              title: "Third Task",
              description: "",
              category: "Web",
              difficulty: "hard",
              baseScore: 200,
              points: 200,
              createdAt: "2026-12-01T10:00:00Z",
            },
          ],
        },
      ]);
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(challengesApi.submitFlag).mockResolvedValueOnce({
        correct: false,
        isCorrect: false,
        pointsAdded: 0,
        message: "Неверный флаг",
      } as never);

      const { unmount } = render(
        <MemoryRouter initialEntries={["/participant/tasks/t-2?ctf=comp-7&topic=Web"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Second Task")).toBeInTheDocument();
      expect(document.title).toBe("Second Task — CTF Платформа");

      expect(await screen.findByRole("link", { name: "← Пред. задача" })).toHaveAttribute(
        "href",
        "/participant/tasks/t-1?ctf=comp-7&topic=Web",
      );
      expect(screen.getByRole("link", { name: "След. задача →" })).toHaveAttribute(
        "href",
        "/participant/tasks/t-3?ctf=comp-7&topic=Web",
      );

      expect(screen.getByText("challenge_archive.zip")).toBeInTheDocument();
      const attachmentLink = screen.getByRole("link", { name: "Скачать" });
      expect(attachmentLink).toHaveAttribute("download", "challenge_archive.zip");

      const flagInput = screen.getByPlaceholderText("CTF{...}");
      expect(flagInput).toHaveAttribute("autocomplete", "off");
      expect(flagInput).toHaveAttribute("spellcheck", "false");
      expect(flagInput).toHaveAttribute("autocapitalize", "off");

      await user.type(flagInput, "CTF{{typo}");
      await user.click(screen.getByRole("button", { name: "Отправить флаг" }));

      await waitFor(() => {
        expect(challengesApi.submitFlag).toHaveBeenCalledTimes(1);
      });
      expect(flagInput).toHaveValue("CTF{typo}");

      unmount();
      expect(document.title).toBe(prevTitle);
    });

    it("renders inline error state with retry and back button on task load failure", async () => {
      const user = userEvent.setup();
      vi.mocked(challengesApi.getById)
        .mockRejectedValueOnce(new Error("Сервер недоступен"))
        .mockResolvedValueOnce({
          id: "task-1",
          title: "Восстановленная задача",
          description: "Описание",
          category: "Web",
          difficulty: "medium",
          baseScore: 150,
          points: 150,
          taskType: "FLAG",
          createdAt: "2026-12-01T10:00:00Z",
        });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);

      render(
        <MemoryRouter initialEntries={["/participant/tasks/task-1?ctf=comp-7"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
            <Route path="/participant/ctf" element={<div>CTF List</div>} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Не удалось загрузить задание")).toBeInTheDocument();
      expect(screen.getByText("Сервер недоступен")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "← К списку CTF" })).toHaveAttribute(
        "href",
        "/participant/ctf?ctf=comp-7",
      );

      await user.click(screen.getByRole("button", { name: "Повторить" }));
      expect(await screen.findByText("Восстановленная задача")).toBeInTheDocument();
      expect(screen.getByText("Средняя")).toBeInTheDocument();
    });

    it("shows live cooldown countdown on 429 and refreshes submit status when countdown expires", async () => {
      const { ApiError } = await import("@/shared/api/client");
      const user = userEvent.setup();
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "task-cd",
        title: "Cooldown Task",
        description: "Test cooldown",
        category: "Web",
        difficulty: "easy",
        baseScore: 100,
        points: 100,
        taskType: "FLAG",
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(attemptsApi.getSubmitStatus)
        .mockResolvedValueOnce({
          remainingAttemptsMinute: 1,
          maxAttemptsMinute: 5,
          remainingAttemptsHour: 21,
          maxAttemptsHour: 25,
          retryAfterSeconds: 0,
        })
        .mockResolvedValueOnce({
          remainingAttemptsMinute: 1,
          maxAttemptsMinute: 5,
          remainingAttemptsHour: 21,
          maxAttemptsHour: 25,
          retryAfterSeconds: 0,
        });
      vi.mocked(challengesApi.submitFlag).mockRejectedValueOnce(
        new ApiError("Слишком много неверных попыток.", 429, {
          retryAfterSeconds: 2,
          remainingAttemptsMinute: 0,
          maxAttemptsMinute: 5,
          remainingAttemptsHour: 20,
          maxAttemptsHour: 25,
        }),
      );

      render(
        <MemoryRouter initialEntries={["/participant/tasks/task-cd"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Cooldown Task")).toBeInTheDocument();
      const input = screen.getByPlaceholderText("CTF{...}");
      await user.type(input, "CTF{wrong}");
      await user.click(screen.getByRole("button", { name: "Отправить флаг" }));

      expect(
        await screen.findByText("Подождите 2 сек перед следующей попыткой"),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Отправить флаг" })).toBeDisabled();
      expect(
        screen.getByText(/Осталось попыток: 0 из 5 за минуту · 20 из 25 за час/),
      ).toBeInTheDocument();

      await waitFor(
        () => {
          expect(screen.queryByText(/Подождите \d+ сек/)).not.toBeInTheDocument();
          expect(attemptsApi.getSubmitStatus).toHaveBeenCalledTimes(2);
        },
        { timeout: 3500 },
      );
    });

    it("passes ?ctf= competitionId to getById and submitFlag when solving in a test competition", async () => {
      const user = userEvent.setup();
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "shared-1",
        title: "Shared Challenge",
        description: "Desc",
        category: "Web",
        difficulty: "easy",
        baseScore: 100,
        points: 100,
        taskType: "FLAG",
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(challengesApi.submitFlag).mockResolvedValue({
        challengeId: "shared-1",
        correct: true,
        isCorrect: true,
        message: "Флаг принят! Тестовое CTF: +100 усл. баллов (не идёт в рейтинг)",
        pointsAdded: 100,
      });

      render(
        <MemoryRouter initialEntries={["/participant/tasks/shared-1?ctf=test-comp"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Shared Challenge")).toBeInTheDocument();
      expect(challengesApi.getById).toHaveBeenCalledWith("shared-1", "test-comp");

      await user.type(screen.getByPlaceholderText("CTF{...}"), "CTF{{ok}");
      await user.click(screen.getByRole("button", { name: "Отправить флаг" }));

      await waitFor(() => {
        expect(challengesApi.submitFlag).toHaveBeenCalledWith("shared-1", "CTF{ok}", "test-comp");
      });
    });

    it("isolates solved badge and attempt history in rated competition when task solved only in test competition", async () => {
      const user = userEvent.setup();
      vi.mocked(challengesApi.getById).mockResolvedValue({
        id: "shared-1",
        title: "Shared Challenge",
        description: "Desc",
        category: "Web",
        difficulty: "easy",
        baseScore: 100,
        points: 100,
        taskType: "FLAG",
        createdAt: "2026-12-01T10:00:00Z",
      });
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([
        {
          attemptId: "a-test",
          challengeId: "shared-1",
          challengeTitle: "Shared Challenge",
          correct: true,
          earnedPoints: 100,
          submittedAt: "2026-12-26T10:00:00Z",
          competitionId: "test-comp",
          testCompetition: true,
        },
      ]);
      vi.mocked(challengesApi.submitFlag).mockResolvedValue({
        challengeId: "shared-1",
        correct: true,
        isCorrect: true,
        message: "Флаг принят! Начислено баллов: 100",
        pointsAdded: 100,
      });

      render(
        <MemoryRouter initialEntries={["/participant/tasks/shared-1?ctf=real-comp"]}>
          <Routes>
            <Route path="/participant/tasks/:taskId" element={<ParticipantTaskPage />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText("Shared Challenge")).toBeInTheDocument();
      expect(challengesApi.getById).toHaveBeenCalledWith("shared-1", "real-comp");
      expect(screen.queryByText("✓ Решено")).not.toBeInTheDocument();
      expect(screen.queryByText(/тест\./)).not.toBeInTheDocument();
      expect(screen.getByText("Попыток пока нет.")).toBeInTheDocument();

      await user.type(screen.getByPlaceholderText("CTF{...}"), "CTF{{ok}");
      await user.click(screen.getByRole("button", { name: "Отправить флаг" }));

      await waitFor(() => {
        expect(challengesApi.submitFlag).toHaveBeenCalledWith("shared-1", "CTF{ok}", "real-comp");
      });
    });
  });

  describe("ParticipantCtfPage task links and localization", () => {
    it("passes ?ctf= in task links and renders Russian difficulty and points", async () => {
      vi.mocked(competitionsApi.getAll).mockResolvedValue([
        {
          id: "comp-99",
          title: "CTF Весна",
          description: "",
          status: "active",
          startsAt: "2026-01-01T00:00:00Z",
          endsAt: null,
          ratingVisible: true,
          promoCodesEnabled: true,
          sumTestPoints: false,
          leaderboardHidden: false,
          hiddenStudentIds: [],
          tasks: [
            {
              id: "t-1",
              title: "Crypto Warmup",
              description: "Decrypt me",
              category: "Crypto",
              difficulty: "easy",
              baseScore: 50,
              points: 50,
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
        },
      ]);
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);

      render(
        <MemoryRouter>
          <ParticipantCtfPage />
        </MemoryRouter>,
      );

      expect(await screen.findByText("Crypto Warmup")).toBeInTheDocument();
      expect(screen.getByText("50 б.")).toBeInTheDocument();
      expect(screen.getAllByText("Лёгкая").length).toBeGreaterThanOrEqual(2);
      expect(
        screen.getByRole("link", { name: "Открыть задание «Crypto Warmup»" }),
      ).toHaveAttribute(
        "href",
        "/participant/tasks/t-1?ctf=comp-99",
      );
    });
  });

  describe("ParticipantProfilePage", () => {
    it("renders attendance legend and does not show the student token field", async () => {
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(leaderboardApi.getAll).mockResolvedValue([]);
      vi.mocked(gradebookApi.getMyGradebookRow).mockResolvedValue({
        studentId: "s1",
        fullName: "Иванов Иван",
        groupName: "БИСТ-22-1",
        token: "STD-2026-XYZ",
        status: "active",
        labs: {},
        acceptedLabsCount: 4,
        totalLab: 60,
        lPercent: 41.96,
        kt1: 10,
        kt2: 10,
        kt3: 0,
        kt4: 0,
        totalKt: 20,
        maxTotalKt: 100,
        kPercent: 20,
        ctfScore: 50,
        ctfNorm: 100,
        ctfCoeff: 0.5,
        cPercent: 50,
        totalPoints: 80,
        maxTotalPoints: 243,
        sScore: 32.92,
        isEligible: false,
        grade: 2,
      } as never);
      vi.mocked(attendanceApi.getMyAttendance).mockResolvedValue({
        studentId: "s1",
        studentName: "Иванов Иван",
        groupName: "БИСТ-22-1",
        lectures: { "1": "PRESENT", "2": "ABSENT" },
        practices: { "1": "EXCUSED" },
        lecturesPresentCount: 1,
        practicesPresentCount: 0,
        excusedCount: 1,
        attendancePercent: 50,
      } as never);

      render(<ParticipantProfilePage />);

      expect(await screen.findByText("Личные данные и итоговая оценка")).toBeInTheDocument();
      expect(screen.queryByText("Токен")).not.toBeInTheDocument();
      expect(screen.queryByText("STD-2026-XYZ")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Скопировать" })).not.toBeInTheDocument();

      const legend = screen.getByLabelText("Расшифровка отметок посещаемости");
      expect(legend).toHaveTextContent(/П.*присутствовал/);
      expect(legend).toHaveTextContent(/Н.*отсутствовал/);
      expect(legend).toHaveTextContent(/У.*уважительная причина/);
    });

    it("renders dynamic lab and KT columns matching the student group curriculum (3 labs and 2 KTs)", async () => {
      vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
      vi.mocked(leaderboardApi.getAll).mockResolvedValue([]);
      vi.mocked(gradebookApi.getMyGradebookRow).mockResolvedValue({
        studentId: "s1",
        fullName: "Иванов Иван",
        groupName: "3-104",
        status: "active",
        labsCount: 3,
        maxLabScore: 34,
        ktCount: 2,
        labs: {
          1: { labNumber: 1, score: 10, maxScore: 10, rawScore: 8, maxRawScore: 8, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
          2: { labNumber: 2, score: 12, maxScore: 12, rawScore: 10, maxRawScore: 10, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
          3: { labNumber: 3, score: 0, maxScore: 12, rawScore: 0, maxRawScore: 10, defenseScore: 0, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: false },
        },
        acceptedLabsCount: 2,
        totalLab: 22,
        lPercent: 64.71,
        kt1: 25,
        kt2: 0,
        kt3: 0,
        kt4: 0,
        ktScores: { 1: 25, 2: 0 },
        maxKtScores: { 1: 25, 2: 25 },
        totalKt: 25,
        maxTotalKt: 50,
        kPercent: 50,
        ctfScore: 20,
        ctfNorm: 40,
        ctfCoeff: 0.5,
        cPercent: 50,
        totalPoints: 47,
        maxTotalPoints: 84,
        sScore: 57.36,
        isEligible: false,
        grade: 2,
      } as never);
      vi.mocked(attendanceApi.getMyAttendance).mockResolvedValue(null as never);

      render(<ParticipantProfilePage />);

      expect(
        await screen.findByText("Детализация по ведомости (ЛР 1–3 и КТ 1–2)"),
      ).toBeInTheDocument();
      expect(screen.getByText(/не зачтены все 3 обязательных ЛР/)).toBeInTheDocument();

      expect(screen.getByRole("columnheader", { name: "ЛР 1" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "ЛР 3" })).toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "ЛР 4" })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "ЛР 8" })).not.toBeInTheDocument();

      expect(screen.getByRole("columnheader", { name: "КТ 1" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "КТ 2" })).toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "КТ 3" })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "КТ 4" })).not.toBeInTheDocument();
    });

    it("displays error state with Retry button when API requests fail instead of hiding errors", async () => {
      const user = userEvent.setup();
      vi.mocked(attemptsApi.getHistory).mockRejectedValueOnce(new Error("Ошибка сети"));
      vi.mocked(leaderboardApi.getAll).mockRejectedValueOnce(new Error("Ошибка сети"));
      vi.mocked(gradebookApi.getMyGradebookRow).mockRejectedValueOnce(new Error("Ошибка сети"));
      vi.mocked(attendanceApi.getMyAttendance).mockRejectedValueOnce(new Error("Ошибка сети"));

      render(<ParticipantProfilePage />);

      expect(await screen.findByText("Ошибка сети")).toBeInTheDocument();
      const retryButton = screen.getByRole("button", { name: "Повторить" });
      expect(retryButton).toBeInTheDocument();

      vi.mocked(attemptsApi.getHistory).mockResolvedValueOnce([]);
      vi.mocked(leaderboardApi.getAll).mockResolvedValueOnce([]);
      vi.mocked(gradebookApi.getMyGradebookRow).mockResolvedValueOnce(null as never);
      vi.mocked(attendanceApi.getMyAttendance).mockResolvedValueOnce(null as never);

      await user.click(retryButton);
      expect(await screen.findByText("Личные данные и итоговая оценка")).toBeInTheDocument();
    });
  });
});
