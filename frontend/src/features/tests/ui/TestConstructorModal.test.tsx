import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TestConstructorModal } from "./TestConstructorModal";

describe("TestConstructorModal", () => {
  it("switches between 'Вопросы' and 'Варианты ответа' tabs and uses accessible icon buttons", async () => {
    const onEditQuestion = vi.fn();
    const onDeleteQuestion = vi.fn();
    const onSelectQuestion = vi.fn();

    render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Итоговый тест"
        onClose={vi.fn()}
        questions={[
          {
            id: "q1",
            text: "Что такое XSS?",
            type: "RADIO",
            points: 5,
            ordering: 1,
            options: [{ id: "o1", text: "Межсайтовый скриптинг", isCorrect: true, ordering: 1 }],
          } as never,
        ]}
        selectedQuestionId="q1"
        isQuestionsLoading={false}
        onSelectQuestion={onSelectQuestion}
        onStartEditQuestion={onEditQuestion}
        onDeleteQuestion={onDeleteQuestion}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    expect(screen.getByRole("tab", { name: "Вопросы" })).toBeInTheDocument();
    const optionsTab = screen.getByRole("tab", { name: "Варианты ответа" });
    await userEvent.click(optionsTab);
    expect(optionsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Панель вариантов")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Редактировать вопрос" }));
    expect(onEditQuestion).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Удалить вопрос" }));
    expect(onDeleteQuestion).toHaveBeenCalledWith("q1");
  });

  it("auto-switches to 'Варианты ответа' on question selection and avoids legacy styles or emojis", async () => {
    const onSelectQuestion = vi.fn();
    const question = {
      id: "q1",
      testId: "t1",
      text: "Что такое SQLi?",
      type: "CHECKBOX" as const,
      points: 10,
      ordering: 1,
      options: [],
    };

    render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Базовый тест"
        onClose={vi.fn()}
        questions={[question]}
        selectedQuestionId={null}
        isQuestionsLoading={false}
        onSelectQuestion={onSelectQuestion}
        onStartEditQuestion={vi.fn()}
        onDeleteQuestion={vi.fn()}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    expect(screen.getByText(/Вопросы \(1\)/)).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Что такое SQLi?"));
    expect(onSelectQuestion).toHaveBeenCalledWith(question);
    expect(screen.getByRole("tab", { name: "Варианты ответа" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    expect(document.body.innerHTML).not.toContain("✏️");
    expect(document.body.innerHTML).not.toContain("❌");
    expect(document.body.innerHTML).not.toContain("var(--card-bg)");
    expect(document.body.innerHTML).not.toContain("580px");
  });

  it("renders loading and empty question states", () => {
    const { rerender } = render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Пустой тест"
        onClose={vi.fn()}
        questions={[]}
        selectedQuestionId={null}
        isQuestionsLoading
        onSelectQuestion={vi.fn()}
        onStartEditQuestion={vi.fn()}
        onDeleteQuestion={vi.fn()}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    expect(screen.getByText("Загрузка вопросов...")).toBeInTheDocument();

    rerender(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Пустой тест"
        onClose={vi.fn()}
        questions={[]}
        selectedQuestionId={null}
        isQuestionsLoading={false}
        onSelectQuestion={vi.fn()}
        onStartEditQuestion={vi.fn()}
        onDeleteQuestion={vi.fn()}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    expect(
      screen.getByText("Вопросов пока нет. Добавьте первый вопрос ниже."),
    ).toBeInTheDocument();
  });

  it("displays TEXT free-text label and stripped Markdown description in question list", () => {
    render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: КТ1"
        onClose={vi.fn()}
        questions={[
          {
            id: "q-text",
            testId: "t1",
            text: "Объясните принцип работы TLS",
            description: "Укажите **ключевые** этапы `handshake`",
            type: "TEXT",
            points: 10,
            ordering: 1,
            options: [],
          },
        ]}
        selectedQuestionId="q-text"
        isQuestionsLoading={false}
        onSelectQuestion={vi.fn()}
        onStartEditQuestion={vi.fn()}
        onDeleteQuestion={vi.fn()}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Свободный ответ</div>}
      />,
    );

    expect(screen.getByText(/TEXT · Свободный ответ/i)).toBeInTheDocument();
    expect(screen.getByText(/Укажите ключевые этапы handshake/i)).toBeInTheDocument();
  });

  it("triggers onCloneQuestion and onPreviewTest when clicked", async () => {
    const onCloneQuestion = vi.fn();
    const onPreviewTest = vi.fn();
    const question = {
      id: "q-clone",
      testId: "t1",
      text: "Клонируемый вопрос",
      type: "RADIO" as const,
      points: 5,
      ordering: 1,
      options: [],
    };

    render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Клон"
        onClose={vi.fn()}
        questions={[question]}
        selectedQuestionId="q-clone"
        isQuestionsLoading={false}
        onSelectQuestion={vi.fn()}
        onStartEditQuestion={vi.fn()}
        onDeleteQuestion={vi.fn()}
        onCloneQuestion={onCloneQuestion}
        onPreviewTest={onPreviewTest}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Предпросмотр" }));
    expect(onPreviewTest).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Дублировать вопрос" }));
    expect(onCloneQuestion).toHaveBeenCalledWith(question);
  });
});
