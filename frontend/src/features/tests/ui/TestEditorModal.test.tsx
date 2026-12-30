import { useState, type FormEvent } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Competition } from "@/shared/types/competition";
import type { Group, Stream } from "@/shared/types/education";
import {
  EMPTY_TEST_FORM,
  TestEditorModal,
  type TestFormState,
} from "./TestEditorModal";

const sampleCompetitions: Competition[] = [
  {
    id: "comp-1",
    title: "Осенний CTF 2026",
    description: "",
    status: "active",
    startsAt: null,
    endsAt: null,
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    visibilityScope: "ALL",
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-01T00:00:00Z",
  },
];

const sampleStreams: Stream[] = [
  {
    id: "flow-1",
    name: "Поток ИБ-2026",
    createdAt: "2026-09-01T00:00:00Z",
  },
];

const sampleGroups: Group[] = [
  {
    id: "grp-1",
    name: "ИБ-101",
    streamId: "flow-1",
    streamName: "Поток ИБ-2026",
    createdAt: "2026-09-01T00:00:00Z",
  },
  {
    id: "grp-2",
    name: "ИБ-102",
    streamId: "flow-1",
    streamName: "Поток ИБ-2026",
    createdAt: "2026-09-01T00:00:00Z",
  },
];

interface HarnessProps {
  initialForm?: Partial<TestFormState>;
  editingTestId?: string | null;
  isDirty?: boolean;
  onSubmit?: (event: FormEvent, form: TestFormState) => void;
  onClose?: () => void;
}

const Harness = ({
  initialForm,
  editingTestId = null,
  isDirty = false,
  onSubmit,
  onClose,
}: HarnessProps) => {
  const [form, setForm] = useState<TestFormState>({
    ...EMPTY_TEST_FORM,
    ...initialForm,
  });

  return (
    <TestEditorModal
      open
      editingTestId={editingTestId}
      form={form}
      onFormChange={setForm}
      isDirty={isDirty}
      isSaving={false}
      competitions={sampleCompetitions}
      streams={sampleStreams}
      groups={sampleGroups}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(e, form);
      }}
      onClose={onClose ?? vi.fn()}
    />
  );
};

describe("TestEditorModal", () => {
  it("renders header status badge, 3 status buttons, time limit chips, and live footer summary", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = screen.getByRole("dialog", { name: "Новый тест" });
    expect(within(dialog).getByTestId("tze-header-status")).toHaveTextContent("Черновик");
    expect(within(dialog).getByTestId("tze-foot-summary")).toHaveTextContent(
      "Черновик · 30 мин · Порог 50 · 1 поп. · Для всех",
    );

    const statusGroup = within(dialog).getByRole("group", { name: "Статус публикации" });
    expect(within(statusGroup).getAllByRole("button")).toHaveLength(3);
    await user.click(within(statusGroup).getByRole("button", { name: "Активен" }));
    expect(within(dialog).getByTestId("tze-header-status")).toHaveTextContent("Активен");

    const limitGroup = within(dialog).getByRole("group", {
      name: "Быстрый выбор лимита времени",
    });
    await user.click(within(limitGroup).getByRole("button", { name: "∞" }));
    expect(within(dialog).getByLabelText("Лимит, мин")).toHaveValue(null);
    expect(within(dialog).getByTestId("tze-foot-summary")).toHaveTextContent(
      "Активен · Без лимита · Порог 50 · 1 поп. · Для всех",
    );

    await user.click(within(limitGroup).getByRole("button", { name: "45м" }));
    expect(within(dialog).getByLabelText("Лимит, мин")).toHaveValue(45);
    expect(within(dialog).getByTestId("tze-foot-summary")).toHaveTextContent(
      "Активен · 45 мин · Порог 50 · 1 поп. · Для всех",
    );
  });

  it("supports markdown toolbar and editor/preview toggle without legacy hint", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = screen.getByRole("dialog", { name: "Новый тест" });
    expect(within(dialog).queryByText(/Поддерживается Markdown/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "B" }));
    expect(within(dialog).getByLabelText("Текст описания")).toHaveValue("**жирный**");

    await user.click(within(dialog).getByRole("button", { name: "Предпросмотр" }));
    expect(within(dialog).getByText("жирный").tagName).toBe("STRONG");
  });

  it("toggles answers visibility switch, presets, custom DatePicker/TimePicker including 23:59, and clear button", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);

    // No native datetime-local input
    expect(container.querySelector('input[type="datetime-local"]')).toBeNull();

    const dialog = screen.getByRole("dialog", { name: "Новый тест" });
    const answersSwitch = within(dialog).getByRole("switch", {
      name: "Показывать вопросы и ответы после сдачи",
    });
    expect(answersSwitch).toHaveAttribute("aria-checked", "true");

    // Pick +24 ч preset
    await user.click(within(dialog).getByRole("button", { name: "+24 ч" }));
    const clearBtn = within(dialog).getByRole("button", {
      name: "Очистить дату показа ответов",
    });
    expect(clearBtn).not.toBeDisabled();

    // Clear with ✕
    await user.click(clearBtn);
    expect(within(dialog).getByRole("button", { name: "Без срока" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Pick time 23:59 via custom TimePicker
    await user.click(within(dialog).getByRole("button", { name: "Время показа ответов" }));
    const timeDialog = within(dialog).getByRole("dialog", { name: "Выбор времени" });
    const manualInput = within(timeDialog).getByLabelText("Своё время (ЧЧ:ММ)");
    await user.type(manualInput, "23:59{Enter}");
    expect(within(dialog).getByRole("button", { name: "Время показа ответов" })).toHaveTextContent(
      "23:59",
    );

    // Turn off toggle switch -> deadline controls become disabled
    await user.click(answersSwitch);
    expect(answersSwitch).toHaveAttribute("aria-checked", "false");
    expect(within(dialog).getByRole("button", { name: "Без срока" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "+24 ч" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "+7 дн." })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Дата показа ответов" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Время показа ответов" })).toBeDisabled();
    expect(clearBtn).toBeDisabled();
  });

  it("links KT number with CONTROL_POINT type and manages targeted audience mutual exclusion", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = screen.getByRole("dialog", { name: "Новый тест" });

    // KT number -> CONTROL_POINT, switching back to LECTURE clears KT number
    await user.selectOptions(within(dialog).getByLabelText("Привязка к КТ в ведомости (1–12)"), "3");
    expect(within(dialog).getByLabelText("Тип теста")).toHaveValue("CONTROL_POINT");

    await user.selectOptions(within(dialog).getByLabelText("Тип теста"), "LECTURE");
    expect(within(dialog).getByLabelText("Привязка к КТ в ведомости (1–12)")).toHaveValue("");

    // Targeted audience
    await user.selectOptions(within(dialog).getByLabelText("Кому доступно"), "TARGETED");
    const flowCheckbox = within(dialog).getByRole("checkbox", { name: "Поток ИБ-2026" });
    const groupCheckbox = within(dialog).getByRole("checkbox", {
      name: /ИБ-101/,
    });

    await user.click(flowCheckbox);
    expect(flowCheckbox).toBeChecked();
    expect(within(dialog).getByTestId("tze-foot-summary")).toHaveTextContent(
      "Потоки: Поток ИБ-2026",
    );

    // Selecting child group unchecks parent flow
    await user.click(groupCheckbox);
    expect(groupCheckbox).toBeChecked();
    expect(flowCheckbox).not.toBeChecked();
    expect(within(dialog).getByTestId("tze-foot-summary")).toHaveTextContent("Группы: ИБ-101");
  });

  it("enables and resets CTF access gate checkbox based on selected competition", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const dialog = screen.getByRole("dialog", { name: "Новый тест" });
    const gateCheckbox = within(dialog).getByRole("checkbox", {
      name: /Требуется для допуска к CTF/,
    });
    expect(gateCheckbox).toBeDisabled();
    expect(gateCheckbox).not.toBeChecked();

    await user.selectOptions(within(dialog).getByLabelText("Соревнование"), "comp-1");
    expect(gateCheckbox).not.toBeDisabled();

    await user.click(gateCheckbox);
    expect(gateCheckbox).toBeChecked();

    await user.selectOptions(within(dialog).getByLabelText("Соревнование"), "");
    expect(gateCheckbox).toBeDisabled();
    expect(gateCheckbox).not.toBeChecked();
  });

  it("renders edit mode title/button and guards unsaved changes on close", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness editingTestId="test-42" isDirty onClose={onClose} />);

    const dialog = screen.getByRole("dialog", { name: "Редактировать тест" });
    expect(within(dialog).getByRole("button", { name: "Сохранить" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    const confirmDialog = within(dialog).getByRole("alertdialog");
    expect(confirmDialog).toHaveTextContent("Несохранённые изменения");
    expect(onClose).not.toHaveBeenCalled();

    await user.click(within(confirmDialog).getByRole("button", { name: "Закрыть без сохранения" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
