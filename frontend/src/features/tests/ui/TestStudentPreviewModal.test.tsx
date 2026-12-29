import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TestStudentPreviewModal } from "@/features/tests/ui/TestStudentPreviewModal";
import { adminTestsApi, type QuizQuestion } from "@/shared/api/services/tests";

vi.mock("@/shared/api/services/tests", async () => {
  const actual = await vi.importActual<typeof import("@/shared/api/services/tests")>(
    "@/shared/api/services/tests",
  );
  return {
    ...actual,
    adminTestsApi: {
      ...actual.adminTestsApi,
      getAdminQuestions: vi.fn(),
    },
  };
});

const mockQuestions: QuizQuestion[] = [
  {
    id: "q1",
    testId: "t1",
    type: "RADIO",
    text: "Порт HTTPS?",
    points: 10,
    ordering: 1,
    options: [
      { id: "o1", questionId: "q1", text: "443", isCorrect: true },
      { id: "o2", questionId: "q1", text: "80", isCorrect: false },
    ],
  },
  {
    id: "q2",
    testId: "t1",
    type: "CHECKBOX",
    text: "Выберите утилиты",
    points: 15,
    ordering: 2,
    options: [
      { id: "o3", questionId: "q2", text: "nmap", isCorrect: true },
      { id: "o4", questionId: "q2", text: "curl", isCorrect: true },
    ],
  },
  {
    id: "q3",
    testId: "t1",
    type: "SEQUENCE",
    text: "Порядок handshake",
    points: 20,
    ordering: 3,
    options: [
      { id: "o5", questionId: "q3", text: "SYN", sequenceOrder: 1 },
      { id: "o6", questionId: "q3", text: "SYN-ACK", sequenceOrder: 2 },
    ],
  },
  {
    id: "q4",
    testId: "t1",
    type: "TEXT",
    text: "Что такое XSS?",
    points: 25,
    ordering: 4,
    options: [],
  },
];

describe("TestStudentPreviewModal", () => {
  it("loads questions, navigates 1..N, and tracks local answers across all question types", async () => {
    vi.mocked(adminTestsApi.getAdminQuestions).mockResolvedValueOnce(mockQuestions);

    render(
      <TestStudentPreviewModal
        open
        onClose={vi.fn()}
        test={{
          id: "t1",
          title: "КТ 1: Сети",
          description: "Описание теста",
          timeLimitMinutes: 30,
          passingScore: 40,
          type: "CONTROL_POINT",
          ktNumber: 1,
        }}
      />,
    );

    expect(
      screen.getByText("Режим предпросмотра — глазами студента"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Попытка не создаётся, ответы не сохраняются"),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Порт HTTPS?")).toBeInTheDocument();
    });
    expect(screen.getByText(/Вопросов: 4/)).toBeInTheDocument();
    expect(screen.getByText(/Лимит: 30 мин/)).toBeInTheDocument();
    expect(screen.getByText(/Макс. баллов: 70/)).toBeInTheDocument();

    // RADIO interaction
    fireEvent.click(screen.getByRole("radio", { name: "443" }));
    expect(screen.getByText("Отвечено: 1 / 4")).toBeInTheDocument();

    // Navigate to CHECKBOX question via 1..N navigator
    fireEvent.click(screen.getByRole("button", { name: /Вопрос 2/ }));
    expect(screen.getByText("Выберите утилиты")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "nmap" }));
    expect(screen.getByText("Отвечено: 2 / 4")).toBeInTheDocument();

    // Navigate to SEQUENCE question
    fireEvent.click(screen.getByRole("button", { name: /Вопрос 3/ }));
    expect(screen.getByText("Порядок handshake")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Переместить «SYN» ниже" }));
    expect(screen.getByText("Отвечено: 3 / 4")).toBeInTheDocument();

    // Navigate to TEXT question
    fireEvent.click(screen.getByRole("button", { name: /Вопрос 4/ }));
    fireEvent.change(screen.getByPlaceholderText("Введите развёрнутый ответ..."), {
      target: { value: "Cross-site scripting" },
    });
    expect(screen.getByText("Отвечено: 4 / 4")).toBeInTheDocument();

    // Reset clears local answers
    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    expect(screen.getByText("Отвечено: 0 / 4")).toBeInTheDocument();
  });
});
