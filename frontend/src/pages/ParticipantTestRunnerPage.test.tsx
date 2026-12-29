import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { testsApi } from "@/shared/api/services/tests";
import { ParticipantTestRunnerPage } from "./ParticipantTestRunnerPage";

vi.mock("@/shared/api/services/tests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/tests")>();
  return {
    ...actual,
    testsApi: {
      ...actual.testsApi,
      getPublished: vi.fn(),
      getAttempts: vi.fn(),
      startQuiz: vi.fn(),
      getQuestions: vi.fn(),
      saveDraft: vi.fn(),
      submitAnswers: vi.fn(),
      getMyReview: vi.fn(),
    },
  };
});

const renderRunner = () =>
  render(
    <MemoryRouter initialEntries={["/participant/test/t1"]}>
      <Routes>
        <Route path="/participant/test/:testId" element={<ParticipantTestRunnerPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("ParticipantTestRunnerPage", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      currentUser: { id: "u1", fullName: "Студент", role: "participant" } as never,
    });
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      {
        id: "t1",
        title: "Тест 1",
        description: "",
        status: "published",
        timeLimitMinutes: 20,
        maxScore: 20,
        questionsCount: 2,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([]);
    vi.mocked(testsApi.startQuiz).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      studentId: "u1",
      startedAt: new Date().toISOString(),
      score: 0,
      status: "IN_PROGRESS",
      remainingSeconds: 600,
    });
    vi.mocked(testsApi.getQuestions).mockResolvedValue([
      {
        id: "q1",
        testId: "t1",
        text: "Вопрос 1",
        type: "RADIO",
        points: 10,
        ordering: 1,
        options: [
          { id: "o1", questionId: "q1", text: "Вариант А" },
          { id: "o2", questionId: "q1", text: "Вариант Б" },
        ],
      },
      {
        id: "q2",
        testId: "t1",
        text: "Вопрос 2",
        type: "CHECKBOX",
        points: 10,
        ordering: 2,
        options: [
          { id: "o3", questionId: "q2", text: "Чек 1" },
          { id: "o4", questionId: "q2", text: "Чек 2" },
        ],
      },
    ]);
    vi.mocked(testsApi.saveDraft).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      studentId: "u1",
      startedAt: new Date().toISOString(),
      score: 0,
      status: "IN_PROGRESS",
    });
    vi.mocked(testsApi.submitAnswers).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      studentId: "u1",
      startedAt: new Date().toISOString(),
      status: "COMPLETED",
      score: 20,
    });
    vi.mocked(testsApi.getMyReview).mockRejectedValue(new Error("No review"));
  });

  it("shows pre-start confirmation screen before calling startQuiz and resumes IN_PROGRESS directly", async () => {
    const user = userEvent.setup();
    const { unmount } = renderRunner();

    expect(await screen.findByText("Перед началом теста")).toBeInTheDocument();
    expect(screen.getByText(/Вопросов:\s*2/)).toBeInTheDocument();
    expect(screen.getByText(/Лимит времени:\s*20 мин/)).toBeInTheDocument();
    expect(testsApi.startQuiz).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Начать тест/i }));

    await waitFor(() => {
      expect(testsApi.startQuiz).toHaveBeenCalledWith("t1");
      expect(screen.getByText("Вопрос 1")).toBeInTheDocument();
    });

    unmount();
    vi.mocked(testsApi.startQuiz).mockClear();
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att1",
        quizId: "t1",
        studentId: "u1",
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
        remainingSeconds: 500,
      },
    ]);

    renderRunner();

    await waitFor(() => {
      expect(testsApi.startQuiz).toHaveBeenCalledWith("t1");
      expect(screen.getByText("Вопрос 1")).toBeInTheDocument();
    });
    expect(screen.queryByText("Перед началом теста")).not.toBeInTheDocument();
  });

  it("opens ConfirmModal with unanswered count warning before submitting and respects cancel", async () => {
    const user = userEvent.setup();
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att1",
        quizId: "t1",
        studentId: "u1",
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
        remainingSeconds: 600,
      },
    ]);
    renderRunner();

    await waitFor(() => expect(screen.getByText("Вопрос 1")).toBeInTheDocument());

    await user.click(screen.getByText("Вариант А"));
    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/1 из 2/)).toBeInTheDocument();
    expect(screen.getByText(/Неотвеченных вопросов:\s*1/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Вернуться к вопросам/i }));
    expect(testsApi.submitAnswers).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));
    await user.click(screen.getByRole("button", { name: /Завершить и отправить/i }));

    await waitFor(() => {
      expect(testsApi.submitAnswers).toHaveBeenCalledWith("t1", { q1: ["o1"] });
    });
  });

  it("shows draft auto-save error badge with retry button and transitions to saved", async () => {
    const user = userEvent.setup();
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att1",
        quizId: "t1",
        studentId: "u1",
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
        remainingSeconds: 600,
      },
    ]);
    vi.mocked(testsApi.saveDraft)
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        id: "att1",
        quizId: "t1",
        studentId: "u1",
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
      });

    renderRunner();

    await waitFor(() => expect(screen.getByText("Вопрос 1")).toBeInTheDocument());

    await user.click(screen.getByText("Вариант А"));
    expect(screen.getByText("Сохраняется…")).toBeInTheDocument();

    expect(
      await screen.findByText("Не удалось сохранить черновик", {}, { timeout: 2500 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Повторить" }));

    expect(await screen.findByText("Черновик сохранён")).toBeInTheDocument();
  });

  it("renders sticky status bar, updates answered count on selection, and submits attempt", async () => {
    const user = userEvent.setup();
    renderRunner();

    await user.click(await screen.findByRole("button", { name: /Начать тест/i }));
    await waitFor(() => expect(screen.getByText("Вопрос 1")).toBeInTheDocument());

    const stickyBar = screen.getByTestId("test-runner-sticky-bar");
    expect(stickyBar).toBeInTheDocument();
    expect(stickyBar).toHaveTextContent(/0\s*\/\s*2/);

    await user.click(screen.getByText("Вариант А"));
    expect(stickyBar).toHaveTextContent(/1\s*\/\s*2/);

    await user.click(screen.getByText("Чек 1"));
    await user.click(screen.getByText("Чек 2"));
    expect(stickyBar).toHaveTextContent(/2\s*\/\s*2/);

    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));
    await user.click(screen.getByRole("button", { name: /Завершить и отправить/i }));

    await waitFor(() => {
      expect(testsApi.submitAnswers).toHaveBeenCalledWith("t1", {
        q1: ["o1"],
        q2: ["o3", "o4"],
      });
    });
  });

  it("supports reordering SEQUENCE options with mobile-friendly move buttons", async () => {
    const user = userEvent.setup();
    vi.mocked(testsApi.getQuestions).mockResolvedValue([
      {
        id: "q3",
        testId: "t1",
        text: "Упорядочите шаги",
        type: "SEQUENCE",
        points: 10,
        ordering: 1,
        options: [
          { id: "s1", questionId: "q3", text: "Первый шаг" },
          { id: "s2", questionId: "q3", text: "Второй шаг" },
          { id: "s3", questionId: "q3", text: "Третий шаг" },
        ],
      },
    ]);

    renderRunner();

    await user.click(await screen.findByRole("button", { name: /Начать тест/i }));
    await waitFor(() => expect(screen.getByText("Упорядочите шаги")).toBeInTheDocument());

    const moveDownFirst = screen.getByRole("button", {
      name: /Переместить «Первый шаг» ниже/i,
    });
    await user.click(moveDownFirst);

    const stickyBar = screen.getByTestId("test-runner-sticky-bar");
    expect(stickyBar).toHaveTextContent(/1\s*\/\s*1/);

    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));
    await user.click(screen.getByRole("button", { name: /Завершить и отправить/i }));

    await waitFor(() => {
      expect(testsApi.submitAnswers).toHaveBeenCalledWith("t1", {
        q3: ["s2", "s1", "s3"],
      });
    });
  });

  it("renders TEXT textarea preserving case and shows PENDING_REVIEW state after submission", async () => {
    const user = userEvent.setup();
    vi.mocked(testsApi.getQuestions).mockResolvedValue([
      {
        id: "q-text",
        testId: "t1",
        text: "Опишите принцип работы TLS",
        description: "Упомяните **ClientHello** и `TLS 1.3`",
        type: "TEXT",
        points: 10,
        ordering: 1,
        options: [],
      },
    ]);
    vi.mocked(testsApi.submitAnswers).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      studentId: "u1",
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      status: "PENDING_REVIEW",
      score: 0,
    });
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att1",
      quizId: "t1",
      status: "PENDING_REVIEW",
      autoClosedByTimeout: false,
      answers: [
        {
          questionId: "q-text",
          type: "TEXT",
          text: "Опишите принцип работы TLS",
          maxPoints: 10,
          ordering: 1,
          selectedOptionTexts: [],
          textAnswer: "ClientHello -> ServerHello",
        },
      ],
    });

    renderRunner();

    await user.click(await screen.findByRole("button", { name: /Начать тест/i }));
    await waitFor(() => {
      expect(screen.getByText("Опишите принцип работы TLS")).toBeInTheDocument();
      expect(screen.getByText("ClientHello").tagName).toBe("STRONG");
      expect(screen.getByText("TLS 1.3").tagName).toBe("CODE");
    });

    const textarea = screen.getByPlaceholderText("Введите развёрнутый ответ...");
    await user.type(textarea, "ClientHello -> ServerHello");

    const stickyBar = screen.getByTestId("test-runner-sticky-bar");
    expect(stickyBar).toHaveTextContent(/1\s*\/\s*1/);

    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));
    await user.click(screen.getByRole("button", { name: /Завершить и отправить/i }));

    await waitFor(() => {
      expect(testsApi.submitAnswers).toHaveBeenCalledWith("t1", {
        "q-text": ["ClientHello -> ServerHello"],
      });
      expect(screen.getByText("Работа отправлена на проверку")).toBeInTheDocument();
      expect(screen.getByText("ClientHello -> ServerHello")).toBeInTheDocument();
      expect(screen.queryByText(/Ваш результат:/)).not.toBeInTheDocument();
    });
  });

  it("displays teacher review breakdown for COMPLETED attempt", async () => {
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-done",
        quizId: "t1",
        studentId: "u1",
        startedAt: "2026-12-19T10:00:00Z",
        completedAt: "2026-12-19T10:15:00Z",
        status: "COMPLETED",
        score: 12.5,
      },
    ]);
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att-done",
      quizId: "t1",
      status: "COMPLETED",
      autoClosedByTimeout: false,
      score: 12.5,
      maxScore: 20,
      reviewComment: "Отличная работа!",
      answers: [
        {
          questionId: "q-text",
          type: "TEXT",
          text: "Опишите CSRF",
          maxPoints: 10,
          ordering: 1,
          selectedOptionTexts: [],
          textAnswer: "SameSite=Lax",
          verdict: "PARTIAL",
          awardedPoints: 7.5,
          manualComment: "Не упомянут CSRF-токен",
        },
      ],
    });

    renderRunner();

    await waitFor(() => {
      expect(screen.getByText("Разбор ответов")).toBeInTheDocument();
      expect(screen.getByText("Частично")).toBeInTheDocument();
      expect(screen.getByText("7.5 / 10 б.")).toBeInTheDocument();
      expect(screen.getByText("Не упомянут CSRF-токен")).toBeInTheDocument();
      expect(screen.getByText("Отличная работа!")).toBeInTheDocument();
    });
  });

  it("shows Go to CTF CTA when a required test is completed with passing score", async () => {
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      {
        id: "t1",
        competitionId: "comp-42",
        requiredForCtfAccess: true,
        passingScore: 50,
        title: "Входной тест",
        description: "",
        status: "published",
        timeLimitMinutes: 20,
        maxScore: 60,
        questionsCount: 1,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-pass",
        quizId: "t1",
        studentId: "u1",
        startedAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-01T00:10:00Z",
        score: 55,
        status: "COMPLETED",
      },
    ]);
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att-pass",
      quizId: "t1",
      status: "COMPLETED",
      autoClosedByTimeout: false,
      score: 55,
      maxScore: 60,
      answers: [],
    });

    renderRunner();

    expect(
      await screen.findByText("Допуск к CTF получен (набрано 55 из проходных 50 б.)."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Перейти к CTF" })).toBeInTheDocument();
  });

  it("shows insufficient score notice when a required test is completed below passing score", async () => {
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      {
        id: "t1",
        competitionId: "comp-42",
        requiredForCtfAccess: true,
        passingScore: 50,
        title: "Входной тест",
        description: "",
        status: "published",
        timeLimitMinutes: 20,
        maxScore: 60,
        questionsCount: 1,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:10:00Z",
      },
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-fail",
        quizId: "t1",
        studentId: "u1",
        startedAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-01T00:10:00Z",
        score: 49.5,
        status: "COMPLETED",
      },
    ]);
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att-fail",
      quizId: "t1",
      status: "COMPLETED",
      autoClosedByTimeout: false,
      score: 49.5,
      maxScore: 60,
      answers: [],
    });

    renderRunner();

    expect(
      await screen.findByText("Проходной балл для допуска к CTF не набран (49.5 из 50 б.)."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Перейти к CTF" })).not.toBeInTheDocument();
  });

  it("resumes IN_PROGRESS attempt #2 even when COMPLETED attempt #1 exists", async () => {
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      {
        id: "t1",
        maxAttempts: 2,
        title: "Тест с пересдачей",
        description: "",
        status: "published",
        timeLimitMinutes: 20,
        maxScore: 20,
        questionsCount: 2,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-1",
        quizId: "t1",
        studentId: "u1",
        attemptNumber: 1,
        startedAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-01T00:10:00Z",
        score: 10,
        status: "COMPLETED",
      },
      {
        id: "att-2",
        quizId: "t1",
        studentId: "u1",
        attemptNumber: 2,
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
        remainingSeconds: 600,
      },
    ]);
    vi.mocked(testsApi.startQuiz).mockResolvedValue({
      id: "att-2",
      quizId: "t1",
      studentId: "u1",
      attemptNumber: 2,
      startedAt: new Date().toISOString(),
      score: 0,
      status: "IN_PROGRESS",
      remainingSeconds: 600,
    });

    renderRunner();

    expect(await screen.findByText("Вопрос 1")).toBeInTheDocument();
    expect(screen.queryByText("Тест завершен")).not.toBeInTheDocument();
  });

  it("shows only score and numbered comments when answersVisible is false", async () => {
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-hidden",
        quizId: "t1",
        studentId: "u1",
        attemptNumber: 1,
        startedAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-01T00:10:00Z",
        score: 12,
        status: "COMPLETED",
      },
    ]);
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att-hidden",
      quizId: "t1",
      attemptNumber: 1,
      answersVisible: false,
      answersVisibleUntil: null,
      status: "COMPLETED",
      autoClosedByTimeout: false,
      score: 12,
      maxScore: 20,
      answers: [
        {
          questionId: "q1",
          questionNumber: 1,
          ordering: 1,
          selectedOptionTexts: [],
          manualComment: "Тут ты мыслишь неправильно",
        },
        {
          questionId: "q4",
          questionNumber: 4,
          ordering: 4,
          selectedOptionTexts: [],
          manualComment: "Ты перепутал даты",
        },
      ],
    });

    renderRunner();

    expect(await screen.findByText("Комментарии к заданиям")).toBeInTheDocument();
    expect(screen.getByText("Задание 1.")).toBeInTheDocument();
    expect(screen.getByText("Тут ты мыслишь неправильно")).toBeInTheDocument();
    expect(screen.getByText("Задание 4.")).toBeInTheDocument();
    expect(screen.getByText("Ты перепутал даты")).toBeInTheDocument();
    expect(screen.queryByText("Разбор ответов")).not.toBeInTheDocument();
  });

  it("shows retake button with overwrite warning confirmation when attempts remain", async () => {
    const user = userEvent.setup();
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      {
        id: "t1",
        maxAttempts: 2,
        title: "Тест с пересдачей",
        description: "",
        status: "published",
        timeLimitMinutes: 20,
        maxScore: 20,
        questionsCount: 2,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att-1",
        quizId: "t1",
        studentId: "u1",
        attemptNumber: 1,
        startedAt: "2026-01-01T00:00:00Z",
        completedAt: "2026-01-01T00:10:00Z",
        score: 14,
        status: "COMPLETED",
      },
    ]);
    vi.mocked(testsApi.getMyReview).mockResolvedValue({
      attemptId: "att-1",
      quizId: "t1",
      attemptNumber: 1,
      answersVisible: true,
      status: "COMPLETED",
      autoClosedByTimeout: false,
      score: 14,
      maxScore: 20,
      answers: [],
    });

    renderRunner();

    const retakeBtn = await screen.findByRole("button", { name: "Пройти повторно (попытка 2 из 2)" });
    await user.click(retakeBtn);
    expect(await screen.findByText(/перезапишет предыдущий балл/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Начать попытку" }));

    await waitFor(() => {
      expect(testsApi.startQuiz).toHaveBeenCalledWith("t1");
    });
  });

  it("renders calm high-contrast danger timer without animate-pulse and with reduced-motion indicator", async () => {
    vi.mocked(testsApi.getAttempts).mockResolvedValue([
      {
        id: "att1",
        quizId: "t1",
        studentId: "u1",
        startedAt: new Date().toISOString(),
        score: 0,
        status: "IN_PROGRESS",
        remainingSeconds: 45,
      },
    ]);
    vi.mocked(testsApi.startQuiz).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      studentId: "u1",
      startedAt: new Date().toISOString(),
      score: 0,
      status: "IN_PROGRESS",
      remainingSeconds: 45,
    });

    renderRunner();

    const timer = await screen.findByRole("timer");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(timer).not.toHaveClass("animate-pulse");
    expect(timer).toHaveClass("border-danger/40", "bg-danger/[0.12]", "text-danger", "font-bold");
    expect(timer).toHaveTextContent(/Осталось:\s*00:4[0-5]/);

    const animatedDots = timer.querySelectorAll(".animate-ping");
    expect(animatedDots.length).toBe(1);
    animatedDots.forEach((el) => {
      expect(el).toHaveClass("motion-reduce:animate-none");
    });
  });
});
