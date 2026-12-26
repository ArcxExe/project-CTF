import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminTestsApi } from "@/shared/api/services/tests";
import type { AdminQuizAttemptReview, CtfTest } from "@/shared/api/services/tests";
import { QuizReviewModal } from "./QuizReviewModal";

vi.mock("@/shared/api/services/tests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/tests")>();
  return {
    ...actual,
    adminTestsApi: {
      ...actual.adminTestsApi,
      getAttemptSummaries: vi.fn(),
      getAttemptReview: vi.fn(),
      saveAttemptReview: vi.fn(),
      grantExtraAttempt: vi.fn(),
    },
  };
});

const mockTest: CtfTest = {
  id: "test-1",
  title: "КТ1 по безопасности",
  description: "",
  status: "published",
  type: "CONTROL_POINT",
  ktNumber: 1,
  timeLimitMinutes: 45,
  questionsCount: 2,
  maxScore: 15,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

const pendingReviewData: AdminQuizAttemptReview = {
  attemptId: "att-1",
  quizId: "test-1",
  testTitle: "КТ1 по безопасности",
  ktNumber: 1,
  studentId: "stu-1",
  studentName: "Иванов Иван",
  studentCode: "IB-01",
  groupName: "ИБ-21",
  status: "PENDING_REVIEW",
  startedAt: "2026-12-19T10:00:00Z",
  completedAt: "2026-12-19T10:20:00Z",
  autoClosedByTimeout: false,
  score: null,
  maxScore: 15,
  hasManualKtOverride: true,
  ungradedTextQuestionsCount: 1,
  answers: [
    {
      questionId: "q-radio",
      type: "RADIO",
      text: "Что такое XSS?",
      maxPoints: 5,
      ordering: 1,
      options: [
        { id: "o-1", questionId: "q-radio", text: "Cross-Site Scripting", isCorrect: true },
        { id: "o-2", questionId: "q-radio", text: "SQL Injection", isCorrect: false },
      ],
      selectedOptionIds: ["o-1"],
      autoIsCorrect: true,
      autoPoints: 5,
      awardedPoints: 5,
      manuallyGraded: false,
    },
    {
      questionId: "q-text",
      type: "TEXT",
      text: "Опишите защиту от CSRF",
      description: "Проверьте наличие **SameSite**",
      maxPoints: 10,
      ordering: 2,
      options: [],
      selectedOptionIds: [],
      textAnswer: "SameSite=Lax + CSRF Token",
      autoIsCorrect: null,
      autoPoints: 0,
      awardedPoints: 0,
      manuallyGraded: false,
    },
  ],
};

describe("QuizReviewModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminTestsApi.getAttemptSummaries).mockResolvedValue([
      {
        attemptId: "att-1",
        quizId: "test-1",
        studentId: "stu-1",
        studentName: "Иванов Иван",
        studentCode: "IB-01",
        groupName: "ИБ-21",
        status: "PENDING_REVIEW",
        startedAt: "2026-12-19T10:00:00Z",
        completedAt: "2026-12-19T10:20:00Z",
        autoClosedByTimeout: false,
        score: null,
        maxScore: 15,
        totalQuestions: 2,
        textQuestionsCount: 1,
        ungradedQuestionsCount: 1,
        hasManualKtOverride: true,
      },
    ]);
    vi.mocked(adminTestsApi.getAttemptReview).mockResolvedValue(pendingReviewData);
    vi.mocked(adminTestsApi.saveAttemptReview).mockResolvedValue({
      ...pendingReviewData,
      status: "COMPLETED",
      score: 14.5,
      ungradedTextQuestionsCount: 0,
    });
  });

  it("grades TEXT and RADIO answers, supports lowering and bonus points, and enforces ungraded guard", async () => {
    const user = userEvent.setup();
    const onReviewUpdated = vi.fn();

    vi.mocked(adminTestsApi.saveAttemptReview)
      .mockResolvedValueOnce({
        ...pendingReviewData,
        status: "PENDING_REVIEW",
        score: null,
        ungradedTextQuestionsCount: 1,
        answers: [
          {
            ...pendingReviewData.answers[0],
            awardedPoints: 2.5,
            manuallyGraded: true,
            manualIsCorrect: true,
          },
          {
            ...pendingReviewData.answers[1],
            awardedPoints: 0,
            manuallyGraded: false,
          },
        ],
      })
      .mockResolvedValueOnce({
        ...pendingReviewData,
        status: "COMPLETED",
        score: 14.5,
        ungradedTextQuestionsCount: 0,
        answers: [
          {
            ...pendingReviewData.answers[0],
            awardedPoints: 2.5,
            manuallyGraded: true,
            manualIsCorrect: true,
          },
          {
            ...pendingReviewData.answers[1],
            awardedPoints: 12,
            manuallyGraded: true,
            manualIsCorrect: true,
          },
        ],
      });

    render(
      <QuizReviewModal open test={mockTest} onClose={vi.fn()} onReviewUpdated={onReviewUpdated} />,
    );

    await waitFor(() => expect(screen.getByText("Иванов Иван")).toBeInTheDocument());
    await user.click(screen.getByText("Иванов Иван"));

    await waitFor(() => {
      expect(screen.getByText("SameSite=Lax + CSRF Token")).toBeInTheDocument();
      expect(screen.getByText("SameSite").tagName).toBe("STRONG");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/ручной override для КТ1/i);

    // Finalize is disabled until TEXT question is graded
    const finalizeBtn = screen.getByRole("button", { name: "Завершить проверку" });
    expect(finalizeBtn).toBeDisabled();

    // Lower RADIO points from 5 to 2.5
    const radioPoints = screen.getByLabelText("Баллы за ответ на вопрос 1");
    await user.clear(radioPoints);
    await user.type(radioPoints, "2.5");

    // Save draft while TEXT is still ungraded
    await user.click(screen.getByRole("button", { name: "Сохранить черновик" }));
    await waitFor(() => {
      expect(adminTestsApi.saveAttemptReview).toHaveBeenCalledWith(
        "att-1",
        expect.objectContaining({ finalize: false }),
      );
    });

    // Give TEXT bonus points (12 > max 10)
    const textPoints = screen.getByLabelText("Баллы за ответ на вопрос 2");
    await user.clear(textPoints);
    await user.type(textPoints, "12");

    expect(screen.getByText("Итого: 14.5 / 15")).toBeInTheDocument();
    expect(finalizeBtn).toBeEnabled();

    await user.click(finalizeBtn);
    await waitFor(() => {
      expect(adminTestsApi.saveAttemptReview).toHaveBeenLastCalledWith(
        "att-1",
        expect.objectContaining({
          finalize: true,
          answers: expect.arrayContaining([
            expect.objectContaining({ questionId: "q-radio", awardedPoints: 2.5 }),
            expect.objectContaining({ questionId: "q-text", awardedPoints: 12 }),
          ]),
        }),
      );
      expect(onReviewUpdated).toHaveBeenCalled();
    });
  });

  it("supports quick Правильно / Неправильно buttons", async () => {
    const user = userEvent.setup();
    render(<QuizReviewModal open test={mockTest} onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Иванов Иван")).toBeInTheDocument());
    await user.click(screen.getByText("Иванов Иван"));
    await waitFor(() => {
      expect(screen.getByText("SameSite=Lax + CSRF Token")).toBeInTheDocument();
      expect(screen.getByText("SameSite").tagName).toBe("STRONG");
    });

    const correctButtons = screen.getAllByRole("button", { name: "Правильно" });
    await user.click(correctButtons[1]); // TEXT question -> 10 points
    expect(screen.getByLabelText("Баллы за ответ на вопрос 2")).toHaveValue(10);

    const wrongButtons = screen.getAllByRole("button", { name: "Неправильно" });
    await user.click(wrongButtons[0]); // RADIO question -> 0 points
    expect(screen.getByLabelText("Баллы за ответ на вопрос 1")).toHaveValue(0);

    expect(screen.getByText("Итого: 10 / 15")).toBeInTheDocument();
  });

  it("allows granting +1 extra attempt from selected attempt review", async () => {
    const user = userEvent.setup();
    vi.mocked(adminTestsApi.grantExtraAttempt).mockResolvedValue({
      studentId: "stu-1",
      studentName: "Иванов Иван",
      studentCode: "IB-01",
      groupName: "ИБ-21",
      extraAttempts: 1,
      usedAttempts: 1,
      allowedAttempts: 2,
    });

    render(<QuizReviewModal open test={mockTest} onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Иванов Иван")).toBeInTheDocument());
    await user.click(screen.getByText("Иванов Иван"));
    const grantBtn = await screen.findByRole("button", { name: "+1 попытка" });
    await user.click(grantBtn);

    await waitFor(() => {
      expect(adminTestsApi.grantExtraAttempt).toHaveBeenCalledWith("test-1", "stu-1", { delta: 1 });
    });
  });
});
