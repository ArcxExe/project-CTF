import { render, screen, within } from "@testing-library/react";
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

    const table = screen.getByRole("table");
    const headerCb = within(table).getByLabelText("Выбрать все на странице") as HTMLInputElement;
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

  it("applies sticky header classes by default and maxHeightClassName with overflow-y-auto", () => {
    const { container, rerender } = render(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        maxHeightClassName="max-h-[65vh]"
      />,
    );

    const wrapper = container.querySelector(".ui-table-wrap");
    expect(wrapper).toHaveClass("max-h-[65vh]", "overflow-y-auto");
    const headers = container.querySelectorAll("thead th");
    headers.forEach((th) => {
      expect(th).toHaveClass("sticky", "top-0", "z-10", "bg-muted");
    });

    rerender(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        stickyHeader={false}
      />,
    );
    container.querySelectorAll("thead th").forEach((th) => {
      expect(th).not.toHaveClass("sticky");
    });
  });

  it("cycles sorting asc -> desc -> null with aria-sort and keeps nulls last", async () => {
    const user = userEvent.setup();
    const sortableRows = [
      { id: "1", name: "Борис", score: 20 },
      { id: "2", name: "Анна", score: null as number | null },
      { id: "3", name: "Виктор", score: 100 },
      { id: "4", name: "Глеб", score: 5 },
    ];
    const sortableColumns = [
      { key: "name", title: "Студент", sortable: true },
      {
        key: "score",
        title: "Баллы",
        sortable: true,
        sortValue: (row: (typeof sortableRows)[number]) => row.score,
        render: (row: (typeof sortableRows)[number]) => <span>{row.score ?? "—"}</span>,
      },
    ];

    render(<DataTable columns={sortableColumns} rows={sortableRows} getRowKey={(r) => r.id} />);

    const table = screen.getByRole("table");
    const getBodyNames = () =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent);

    const scoreTh = within(table).getByRole("columnheader", { name: "Баллы" });
    const scoreBtn = within(scoreTh).getByRole("button", { name: "Баллы" });
    expect(scoreTh).toHaveAttribute("aria-sort", "none");
    expect(getBodyNames()).toEqual(["Борис", "Анна", "Виктор", "Глеб"]);

    // asc: 5, 20, 100, null
    await user.click(scoreBtn);
    expect(scoreTh).toHaveAttribute("aria-sort", "ascending");
    expect(getBodyNames()).toEqual(["Глеб", "Борис", "Виктор", "Анна"]);

    // desc: 100, 20, 5, null
    await user.click(scoreBtn);
    expect(scoreTh).toHaveAttribute("aria-sort", "descending");
    expect(getBodyNames()).toEqual(["Виктор", "Борис", "Глеб", "Анна"]);

    // null: original order
    await user.click(scoreBtn);
    expect(scoreTh).toHaveAttribute("aria-sort", "none");
    expect(getBodyNames()).toEqual(["Борис", "Анна", "Виктор", "Глеб"]);

    // String sorting with Russian collator
    const nameBtn = within(table).getByRole("button", { name: "Студент" });
    await user.click(nameBtn);
    expect(getBodyNames()).toEqual(["Анна", "Борис", "Виктор", "Глеб"]);
  });

  it("toggles row density between Обычная and Компактная", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        densityToggle
      />,
    );

    const table = screen.getByRole("table");
    const firstCell = within(table).getAllByRole("cell")[0];
    const comfortableBtn = screen.getByRole("button", { name: "Обычная" });
    const compactBtn = screen.getByRole("button", { name: "Компактная" });

    expect(comfortableBtn).toHaveAttribute("aria-pressed", "true");
    expect(compactBtn).toHaveAttribute("aria-pressed", "false");
    expect(firstCell).toHaveClass("py-3.5");

    await user.click(compactBtn);
    expect(comfortableBtn).toHaveAttribute("aria-pressed", "false");
    expect(compactBtn).toHaveAttribute("aria-pressed", "true");
    expect(firstCell).toHaveClass("py-2");

    await user.click(comfortableBtn);
    expect(firstCell).toHaveClass("py-3.5");
  });
});
