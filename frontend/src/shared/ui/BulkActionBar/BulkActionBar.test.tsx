import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BulkActionBar } from "./BulkActionBar";

describe("BulkActionBar", () => {
  it("renders nothing when selectedCount is 0", () => {
    const { container } = render(
      <BulkActionBar selectedCount={0} onClearSelection={vi.fn()}>
        <button type="button">Удалить</button>
      </BulkActionBar>,
    );
    expect(container.firstChild).toBeNull();
  });

  it("displays selected count, actions slot, and clears selection", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    render(
      <BulkActionBar selectedCount={3} onClearSelection={onClear}>
        <button type="button">Опубликовать</button>
      </BulkActionBar>,
    );
    expect(screen.getByText("Выбрано: 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Опубликовать" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Снять выделение" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
