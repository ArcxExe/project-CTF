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

  it("renders sticky status bar, updates answered count on selection, and submits attempt", async () => {
    const user = userEvent.setup();
    renderRunner();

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

    await waitFor(() => expect(screen.getByText("Упорядочите шаги")).toBeInTheDocument());

    const moveDownFirst = screen.getByRole("button", {
      name: /Переместить «Первый шаг» ниже/i,
    });
    await user.click(moveDownFirst);

    const stickyBar = screen.getByTestId("test-runner-sticky-bar");
    expect(stickyBar).toHaveTextContent(/1\s*\/\s*1/);

    await user.click(screen.getByRole("button", { name: /Завершить тест/i }));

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
});
