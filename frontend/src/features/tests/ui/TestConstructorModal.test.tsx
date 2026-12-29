import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { QuizQuestion } from "@/shared/api/services/tests";
import { TestConstructorModal } from "./TestConstructorModal";

const makeQuestions = (): QuizQuestion[] => [
  {
    id: "q1",
    testId: "t1",
    type: "RADIO",
    text: "Что такое XSS?",
    description: "Выберите **один** вариант.\n```js\nalert(1)\n```",
    points: 10,
    ordering: 1,
    options: [
      { id: "o1", questionId: "q1", text: "Межсайтовый скриптинг", isCorrect: true, sequenceOrder: 1 },
      { id: "o2", questionId: "q1", text: "SQL-инъекция", isCorrect: false, sequenceOrder: 2 },
    ],
  },
  {
    id: "q2",
    testId: "t1",
    type: "CHECKBOX",
    text: "Идемпотентные HTTP-методы",
    description: "",
    points: 20,
    ordering: 2,
    options: [
      { id: "o3", questionId: "q2", text: "GET", isCorrect: false, sequenceOrder: 1 },
      { id: "o4", questionId: "q2", text: "POST", isCorrect: false, sequenceOrder: 2 },
    ],
  },
  {
    id: "q3",
    testId: "t1",
    type: "SEQUENCE",
    text: "Порядок TLS handshake",
    description: "",
    points: 15,
    ordering: 3,
    options: [
      { id: "o5", questionId: "q3", text: "ClientHello", sequenceOrder: 1 },
      { id: "o6", questionId: "q3", text: "ServerHello", sequenceOrder: 2 },
    ],
  },
  {
    id: "q4",
    testId: "t1",
    type: "TEXT",
    text: "Опишите уязвимость SQLi",
    description: "",
    points: 15,
    ordering: 4,
    options: [],
  },
];

const baseProps = () => ({
  open: true,
  testTitle: "КТ1: Веб-безопасность",
  onClose: vi.fn(),
  questions: makeQuestions(),
  selectedQuestionId: "q1",
  isQuestionsLoading: false,
  onSelectQuestion: vi.fn(),
  onCreateQuestion: vi.fn().mockResolvedValue(null),
  onUpdateQuestion: vi.fn().mockResolvedValue(true),
  onDeleteQuestion: vi.fn(),
  onCloneQuestion: vi.fn().mockResolvedValue(undefined),
  onMoveQuestion: vi.fn().mockResolvedValue(undefined),
  onAddOption: vi.fn().mockImplementation(async (qId, payload) => ({
    id: "new-opt-id",
    questionId: qId,
    text: payload.text,
    isCorrect: payload.isCorrect,
    sequenceOrder: payload.sequenceOrder,
  })),
  onUpdateOption: vi.fn().mockImplementation(async (qId, optId, patch) => ({
    id: optId,
    questionId: qId,
    text: patch.text ?? "Межсайтовый скриптинг",
    isCorrect: patch.isCorrect ?? false,
    sequenceOrder: patch.sequenceOrder,
  })),
  onDeleteOption: vi.fn().mockResolvedValue(true),
  onMoveOption: vi.fn().mockResolvedValue(undefined),
});

describe("TestConstructorModal", () => {
  it("renders Master-Detail header with title, test badge, summary pill, preview toggle and close button", async () => {
    const props = baseProps();
    render(<TestConstructorModal {...props} />);

    expect(screen.getByText("Конструктор вопросов")).toBeInTheDocument();
    expect(screen.getByText("КТ1: Веб-безопасность")).toBeInTheDocument();
    expect(screen.getByText("4 вопр. · Макс. баллов: 60")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Предпросмотр" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("renders sidebar cards with types, points, counts, readiness statuses, actions and pinned create button", async () => {
    const props = baseProps();
    render(<TestConstructorModal {...props} />);

    expect(screen.getByText("Radio")).toBeInTheDocument();
    expect(screen.getByText("Checkbox")).toBeInTheDocument();
    expect(screen.getByText("Порядок")).toBeInTheDocument();
    expect(screen.getAllByText("Произвольный").length).toBe(2);

    expect(screen.getByText("Ручная проверка")).toBeInTheDocument();
    expect(screen.getByText("⚠ Нет правильного")).toBeInTheDocument();
    expect(screen.getAllByText("Готов ✓").length).toBeGreaterThanOrEqual(3);

    await userEvent.click(screen.getAllByRole("button", { name: "Дублировать вопрос" })[0]);
    expect(props.onCloneQuestion).toHaveBeenCalledWith(props.questions[0]);

    await userEvent.click(screen.getAllByRole("button", { name: "Удалить вопрос" })[0]);
    expect(props.onDeleteQuestion).toHaveBeenCalledWith("q1");

    await userEvent.click(screen.getAllByRole("button", { name: "Переместить вопрос ниже" })[0]);
    expect(props.onMoveQuestion).toHaveBeenCalledWith("q1", "down");

    await userEvent.click(screen.getByRole("button", { name: "Добавить вопрос" }));
    expect(props.onCreateQuestion).toHaveBeenCalledTimes(1);
  });

  it("uses 4 type card buttons (no select), quick point chips, and Markdown toolbar without legacy hints or raw emojis", async () => {
    const props = baseProps();
    render(<TestConstructorModal {...props} />);

    expect(document.querySelector("select")).toBeNull();
    expect(document.body.innerHTML).not.toContain("✏️");
    expect(document.body.innerHTML).not.toContain("❌");
    expect(document.body.innerHTML).not.toContain("Поддерживается Markdown:");

    await userEvent.click(screen.getByRole("button", { name: /Множ\. выбор/ }));
    expect(props.onUpdateQuestion).toHaveBeenCalledWith("q1", { type: "CHECKBOX" });

    await userEvent.click(screen.getByRole("button", { name: "20" }));
    expect(props.onUpdateQuestion).toHaveBeenCalledWith("q1", { points: 20 });

    expect(screen.getByRole("button", { name: "Жирный" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Курсив" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Код" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Картинка" })).toBeInTheDocument();

    const mdPreviewTab = screen.getByRole("tab", { name: "Предпросмотр" });
    await userEvent.click(mdPreviewTab);
    expect(mdPreviewTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("один")).toBeInTheDocument();
  });

  it("supports inline RADIO option editing, adding via button and Enter, toggling correct, and deleting", async () => {
    const props = baseProps();
    render(<TestConstructorModal {...props} />);

    expect(screen.getByText("Правильный")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Отметить как правильный: SQL-инъекция/ }));
    expect(props.onUpdateOption).toHaveBeenCalledWith("q1", "o2", { isCorrect: true });

    await userEvent.click(screen.getAllByRole("button", { name: "Удалить вариант ответа" })[1]);
    expect(props.onDeleteOption).toHaveBeenCalledWith("q1", "o2");

    await userEvent.click(screen.getByRole("button", { name: "+ Добавить вариант ответа" }));
    const newInput = screen.getByLabelText("Вариант 3");
    fireEvent.change(newInput, { target: { value: "CSRF" } });
    fireEvent.keyDown(newInput, { key: "Enter" });

    await waitFor(() => {
      expect(props.onAddOption).toHaveBeenCalledWith("q1", {
        text: "CSRF",
        isCorrect: false,
        sequenceOrder: 3,
      });
    });
  });

  it("renders SEQUENCE steps with reorder controls and '+ Добавить шаг'", async () => {
    const props = baseProps();
    props.selectedQuestionId = "q3";
    render(<TestConstructorModal {...props} />);

    expect(screen.getByLabelText("Шаг 1")).toHaveValue("ClientHello");
    expect(screen.getByLabelText("Шаг 2")).toHaveValue("ServerHello");
    expect(screen.getByRole("button", { name: "+ Добавить шаг" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Переместить шаг 1 ниже" }));
    expect(props.onMoveOption).toHaveBeenCalledWith("q3", "o5", "down");
  });

  it("renders manual review info card without reference answer input for TEXT question", () => {
    const props = baseProps();
    props.selectedQuestionId = "q4";
    render(<TestConstructorModal {...props} />);

    expect(screen.getByText("Ручная проверка преподавателем")).toBeInTheDocument();
    expect(
      screen.getByText(/Студент получит многострочное поле для произвольного ответа/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/эталонн/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Добавить вариант ответа" })).not.toBeInTheDocument();
  });

  it("toggles inline student preview mode and renders multiline textarea for TEXT questions", async () => {
    const props = baseProps();
    render(<TestConstructorModal {...props} />);

    await userEvent.click(screen.getByRole("button", { name: "Предпросмотр" }));
    expect(screen.getByText("Предпросмотр глазами студента")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Введите ваш развёрнутый ответ...")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Вернуться в редактор" }));
    expect(screen.getByLabelText("Текст вопроса")).toBeInTheDocument();
  });

  it("renders loading and empty states cleanly", () => {
    const props = baseProps();
    const { rerender } = render(
      <TestConstructorModal
        {...props}
        questions={[]}
        selectedQuestionId={null}
        isQuestionsLoading
      />,
    );
    expect(screen.getByText("Загрузка вопросов...")).toBeInTheDocument();

    rerender(
      <TestConstructorModal
        {...props}
        questions={[]}
        selectedQuestionId={null}
        isQuestionsLoading={false}
      />,
    );
    expect(
      screen.getByText("Вопросов пока нет. Нажмите «+ Добавить вопрос» ниже."),
    ).toBeInTheDocument();
  });
});
