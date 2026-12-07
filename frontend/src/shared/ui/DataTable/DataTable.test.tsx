import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable } from "./DataTable";

describe("DataTable", () => {
  const columns = [
    { key: "name", title: "Студент" },
    {
      key: "score",
      title: "Баллы",
      render: (row: { name: string; score: number }) => <span>{row.score} б.</span>,
    },
  ];
  const rows = [{ name: "Иван Петров", score: 42 }];

  it("renders both desktop table and mobile cards by default", () => {
    const { container } = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowClassName={() => "highlighted-row"}
      />,
    );
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='datatable-cards']")).toBeInTheDocument();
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
});
