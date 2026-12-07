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
});
