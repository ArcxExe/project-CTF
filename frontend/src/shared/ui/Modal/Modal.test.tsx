import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("renders dialog with title, closes on Escape and close button", async () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Редактирование" onClose={onClose}>
        <p>Содержимое окна</p>
      </Modal>,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Редактирование")).toBeInTheDocument();
    expect(screen.getByText("Содержимое окна")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("does not render dialog content when open is false", () => {
    render(
      <Modal open={false} title="Скрытое окно" onClose={vi.fn()}>
        <p>Скрытый текст</p>
      </Modal>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Скрытый текст")).not.toBeInTheDocument();
  });

  it("shows in-modal dirty confirmation on Escape and close button without calling window.confirm", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm");

    render(
      <Modal open title="Редактирование формы" onClose={onClose} isDirty>
        <p>Изменённые поля</p>
      </Modal>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(
      screen.getByText("Есть несохранённые изменения. Закрыть без сохранения?"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Остаться" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Закрыть без сохранения" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmSpy).not.toHaveBeenCalled();

    confirmSpy.mockRestore();
  });

  it("resets internal dirty confirmation prompt when modal closes and reopens", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { rerender } = render(
      <Modal open title="Форма" onClose={onClose} isDirty>
        <p>Поле</p>
      </Modal>,
    );

    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    rerender(
      <Modal open={false} title="Форма" onClose={onClose} isDirty>
        <p>Поле</p>
      </Modal>,
    );

    rerender(
      <Modal open title="Форма" onClose={onClose} isDirty>
        <p>Поле</p>
      </Modal>,
    );

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
