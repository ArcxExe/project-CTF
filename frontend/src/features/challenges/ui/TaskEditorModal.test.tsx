import { useState, type FormEvent } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Challenge } from "@/shared/api/services/challenges";
import type { CourseMaterial } from "@/shared/types/material";
import {
  EMPTY_TASK_FORM,
  TaskEditorModal,
  type TaskFormState,
} from "./TaskEditorModal";

vi.mock("./TaskHintsEditor", () => ({
  TaskHintsEditor: ({ taskId }: { taskId: string }) => (
    <div data-testid="task-hints-editor">Hints for {taskId}</div>
  ),
}));

const sampleMaterials: CourseMaterial[] = [
  {
    id: "mat-1",
    title: "Лекция 1",
    category: "LECTURE",
    visibilityScope: "ALL",
    published: true,
    originalFilename: "lecture-1.md",
    contentType: "text/markdown",
    fileSize: 3174,
    viewable: true,
    previewType: "MARKDOWN",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "mat-2",
    title: "Материал 1",
    category: "OTHER",
    visibilityScope: "ALL",
    published: false,
    originalFilename: "GEMINI.md",
    contentType: "text/markdown",
    fileSize: 1126,
    viewable: true,
    previewType: "MARKDOWN",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
];

interface HarnessProps {
  initialForm?: Partial<TaskFormState>;
  editingTask?: Challenge | null;
  onSubmit?: (event: FormEvent, form: TaskFormState) => void;
  onClose?: () => void;
  markdownMaterials?: CourseMaterial[];
  isFlagHashed?: boolean;
}

const Harness = ({
  initialForm,
  editingTask = null,
  onSubmit,
  onClose,
  markdownMaterials = sampleMaterials,
  isFlagHashed = false,
}: HarnessProps) => {
  const [form, setForm] = useState<TaskFormState>({
    ...EMPTY_TASK_FORM,
    ...initialForm,
  });
  const [isCustomBank, setIsCustomBank] = useState(false);
  const [isCustomWave, setIsCustomWave] = useState(false);

  return (
    <TaskEditorModal
      open
      editingTask={editingTask}
      form={form}
      onFormChange={setForm}
      isDirty={false}
      isSaving={false}
      isLoadingSecrets={false}
      isFlagHashed={isFlagHashed}
      previousFlag=""
      categoryOptions={["Web", "Forensics / IR", "Crypto"]}
      banks={["GLOBAL", "G1"]}
      waveOptions={[1, 2]}
      isCustomBank={isCustomBank}
      onCustomBankChange={setIsCustomBank}
      isCustomWave={isCustomWave}
      onCustomWaveChange={setIsCustomWave}
      markdownMaterials={markdownMaterials}
      isLoadingMaterials={false}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(e, form);
      }}
      onClose={onClose ?? vi.fn()}
    />
  );
};

describe("TaskEditorModal", () => {
  it("renders header code badge, 3 difficulty levels without Хард, default 10 points, and live footer summary", async () => {
    const user = userEvent.setup();
    render(<Harness initialForm={{ taskCode: "IR-013" }} />);

    const dialog = screen.getByRole("dialog", { name: "Новое задание" });
    expect(within(dialog).getByText("IR-013")).toBeInTheDocument();
    expect(within(dialog).getByTestId("te-foot-summary")).toHaveTextContent(
      "IR-013 · Легко · 10 б. · Материалов: 0",
    );

    const diffGroup = within(dialog).getByRole("group", { name: "Сложность" });
    expect(within(diffGroup).getAllByRole("button")).toHaveLength(3);
    expect(within(diffGroup).getByRole("button", { name: "Легко" })).toBeInTheDocument();
    expect(within(diffGroup).getByRole("button", { name: "Средне" })).toBeInTheDocument();
    expect(within(diffGroup).getByRole("button", { name: "Сложно" })).toBeInTheDocument();
    expect(within(diffGroup).queryByText("Хард")).not.toBeInTheDocument();

    expect(within(dialog).getByLabelText("Баллы")).toHaveValue(10);
    const chipsGroup = within(dialog).getByRole("group", { name: "Быстрый выбор баллов" });
    expect(within(chipsGroup).getByRole("button", { name: "10" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(within(diffGroup).getByRole("button", { name: "Средне" }));
    await user.click(within(chipsGroup).getByRole("button", { name: "30" }));
    await user.selectOptions(within(dialog).getByLabelText("Категория"), "Web");

    expect(within(dialog).getByLabelText("Баллы")).toHaveValue(30);
    expect(within(dialog).getByTestId("te-foot-summary")).toHaveTextContent(
      "IR-013 · Web · Средне · 30 б. · Материалов: 0",
    );
  });

  it("supports inline category creation via ОК and Enter, deduplicates, and closes only inline row on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: "Новое задание" });
    const addToggle = within(dialog).getByRole("button", { name: "Создать свою категорию" });

    // Open and close with Escape — modal stays open
    await user.click(addToggle);
    const inputEsc = within(dialog).getByLabelText("Новая категория");
    await user.type(inputEsc, "Temp");
    await user.keyboard("{Escape}");
    expect(within(dialog).queryByLabelText("Новая категория")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Create with Enter
    await user.click(addToggle);
    await user.type(within(dialog).getByLabelText("Новая категория"), "OSINT{Enter}");
    expect(within(dialog).getByLabelText("Категория")).toHaveValue("OSINT");
    expect(within(dialog).queryByLabelText("Новая категория")).not.toBeInTheDocument();

    // Deduplicate case-insensitively with ОК
    await user.click(addToggle);
    await user.type(within(dialog).getByLabelText("Новая категория"), "web");
    await user.click(within(dialog).getByRole("button", { name: "ОК" }));
    expect(within(dialog).getByLabelText("Категория")).toHaveValue("Web");
    const categoryOptions = within(within(dialog).getByLabelText("Категория")).getAllByRole(
      "option",
    );
    expect(categoryOptions.filter((o) => o.textContent?.toLowerCase() === "web")).toHaveLength(1);
  });

  it("supports markdown toolbar, preview toggle, and flag template generator", async () => {
    const user = userEvent.setup();
    render(<Harness initialForm={{ taskCode: "IR-013" }} />);

    const dialog = screen.getByRole("dialog", { name: "Новое задание" });
    await user.click(within(dialog).getByRole("button", { name: "B" }));
    expect(within(dialog).getByLabelText("Текст условия")).toHaveValue("**жирный**");

    await user.click(within(dialog).getByRole("button", { name: "Предпросмотр" }));
    expect(within(dialog).getByText("жирный").tagName).toBe("STRONG");

    await user.click(within(dialog).getByRole("button", { name: "Шаблон" }));
    const flagInput = within(dialog).getByLabelText("Флаг ответа") as HTMLInputElement;
    expect(flagInput.value).toMatch(/^CTF\{ir_013_[a-z0-9]+\}$/);
  });

  it("switches between Materials and Solution tabs, filters .md docs, toggles attach, and validates hidden empty flag on submit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Harness initialForm={{ title: "Nginx logs" }} onSubmit={onSubmit} />);

    const dialog = screen.getByRole("dialog", { name: "Новое задание" });

    // Materials tab
    await user.click(within(dialog).getByRole("tab", { name: /Материалы/ }));
    await user.type(within(dialog).getByLabelText("Ссылка на материал"), "https://example.com/a");
    await user.click(within(dialog).getByRole("button", { name: "+ Добавить" }));
    expect(within(dialog).getByTestId("te-materials-count")).toHaveTextContent("1");

    await user.type(within(dialog).getByLabelText("Поиск Markdown-материалов"), "GEMINI");
    expect(within(dialog).queryByText("Лекция 1")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Материал 1")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Прикрепить" }));
    expect(within(dialog).getByRole("button", { name: "✓ Прикреплено" })).toBeInTheDocument();
    expect(within(dialog).getByTestId("te-materials-count")).toHaveTextContent("2");

    // Solution tab
    await user.click(within(dialog).getByRole("tab", { name: /Разбор решения/ }));
    expect(within(dialog).getByText(/solution_internal/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Внутренний разбор решения"), "grep flag access.log");

    // Submit while on Solution tab with empty flag -> should switch to desc tab and show error
    await user.click(within(dialog).getByRole("button", { name: "Создать задание" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Укажите флаг ответа");
    expect(within(dialog).getByLabelText("Флаг ответа")).toBeInTheDocument();
  });

  it("shows hints tab only in edit mode", async () => {
    const user = userEvent.setup();
    const editingTask: Challenge = {
      id: "task-99",
      title: "Edit me",
      description: "",
      baseScore: 20,
      points: 20,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const { unmount } = render(<Harness />);
    expect(screen.queryByRole("tab", { name: "Подсказки" })).not.toBeInTheDocument();
    unmount();

    render(<Harness editingTask={editingTask} isFlagHashed />);
    expect(screen.getByRole("dialog", { name: "Редактировать задание" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Подсказки" }));
    expect(screen.getByTestId("task-hints-editor")).toHaveTextContent("Hints for task-99");
  });
});
