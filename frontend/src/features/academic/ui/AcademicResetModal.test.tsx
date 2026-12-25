import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AcademicResetModal } from "./AcademicResetModal";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/academicReset", () => ({
  academicResetApi: {
    downloadMetricsCsv: vi.fn(),
    resetSemester: vi.fn(),
  },
}));

describe("AcademicResetModal", () => {
  const streams = [{ id: "st-1", name: "Поток 1" }];
  const groups = [{ id: "gr-1", name: "ИБ-101", streamId: "st-1" }];

  it("resets scopeType, mode, selection, and confirmation input when closed and reopened", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    const { rerender } = render(
      <AcademicResetModal
        open={true}
        onClose={onClose}
        onSuccess={onSuccess}
        streams={streams}
        groups={groups}
      />,
    );

    const streamRadio = screen.getByLabelText("Конкретный поток") as HTMLInputElement;
    await user.click(streamRadio);
    expect(streamRadio.checked).toBe(true);

    const streamSelect = screen.getByLabelText("Выберите поток") as HTMLSelectElement;
    await user.selectOptions(streamSelect, "st-1");
    expect(streamSelect.value).toBe("st-1");

    const fullWipeRadio = screen.getByLabelText(/Полная очистка перед новым набором/i) as HTMLInputElement;
    await user.click(fullWipeRadio);
    expect(fullWipeRadio.checked).toBe(true);

    const phraseInput = screen.getByPlaceholderText("ОЧИСТИТЬ КУРС") as HTMLInputElement;
    await user.type(phraseInput, "ОЧИСТИТЬ КУРС");
    expect(phraseInput.value).toBe("ОЧИСТИТЬ КУРС");
    expect(screen.getByRole("button", { name: "Подтвердить очистку" })).toBeEnabled();

    // Close modal
    rerender(
      <AcademicResetModal
        open={false}
        onClose={onClose}
        onSuccess={onSuccess}
        streams={streams}
        groups={groups}
      />,
    );

    // Reopen modal — all state must be reset to safe defaults
    rerender(
      <AcademicResetModal
        open={true}
        onClose={onClose}
        onSuccess={onSuccess}
        streams={streams}
        groups={groups}
      />,
    );

    expect((screen.getByLabelText("Вся платформа (все потоки и группы)") as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByLabelText("Выберите поток")).not.toBeInTheDocument();
    expect(
      (screen.getByLabelText(/Сбросить только баллы, попытки и посещаемость/i) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect((screen.getByPlaceholderText("ОЧИСТИТЬ КУРС") as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: "Подтвердить очистку" })).toBeDisabled();
  });
});
