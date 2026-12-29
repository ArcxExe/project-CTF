import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTable, type RowKey } from "./DataTable";

describe("DataTable", () => {
  const columns = [
    { key: "name", title: "Студент" },
    {
      key: "score",
      title: "Баллы",
      render: (row: { id: string; name: string; score: number }) => <span>{row.score} б.</span>,
    },
  ];
  const rows = [
    { id: "r1", name: "Иван Петров", score: 42 },
    { id: "r2", name: "Анна Сидорова", score: 55 },
  ];

  it("renders both desktop table and mobile cards by default without selection", () => {
    const { container } = render(
      <DataTable
        columns={columns}
        rows={rows.slice(0, 1)}
        rowClassName={() => "highlighted-row"}
      />,
    );
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='datatable-cards']")).toBeInTheDocument();
    expect(container.querySelectorAll("input[type='checkbox']")).toHaveLength(0);
    expect(screen.getAllByText("Иван Петров").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("42 б.").length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll(".highlighted-row").length).toBe(2);
  });

  it("omits mobile cards when mobileLayout='scroll'", () => {
    const { container } = render(<DataTable columns={columns} rows={rows} mobileLayout="scroll" />);
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='datatable-cards']")).not.toBeInTheDocument();
  });

  it("renders emptyLabel when rows are empty", () => {
    render(<DataTable columns={columns} rows={[]} emptyLabel="Пусто" />);
    expect(screen.getAllByText("Пусто").length).toBeGreaterThanOrEqual(1);
  });

  it("supports row selection, indeterminate header state, and isRowSelectable", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();

    const { rerender } = render(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        selectable
        selectedKeys={new Set<RowKey>(["r1"])}
        onSelectionChange={onSelectionChange}
        isRowSelectable={(r) => r.id === "r1"}
      />,
    );

    const headerCb = screen.getByRole("checkbox", { name: "Выбрать все на странице" }) as HTMLInputElement;
    expect(headerCb.checked).toBe(true);
    expect(headerCb.indeterminate).toBe(false);

    const row2Cb = screen.getByLabelText("Выбрать строку r2") as HTMLInputElement;
    expect(row2Cb).toBeDisabled();

    // Rerender with both selectable and only one selected -> indeterminate
    rerender(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        selectable
        selectedKeys={new Set<RowKey>(["r1"])}
        onSelectionChange={onSelectionChange}
      />,
    );

    expect(headerCb.checked).toBe(false);
    expect(headerCb.indeterminate).toBe(true);

    // Clicking select all selects both
    await user.click(headerCb);
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["r1", "r2"]));

    // Clicking row 1 toggles it off
    await user.click(screen.getByLabelText("Выбрать строку r1"));
    expect(onSelectionChange).toHaveBeenCalledWith(new Set());

    // Mobile card checkbox works too
    await user.click(screen.getByLabelText("Выбрать карточку r2"));
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["r1", "r2"]));
  });
});
