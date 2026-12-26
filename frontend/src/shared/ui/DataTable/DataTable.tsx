import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import "./DataTable.css";

export interface Column<T> {
  key: keyof T | string;
  title: string;
  render?: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  emptyLabel?: string;
  rowClassName?: (row: T) => string;
  getRowKey?: (row: T, index: number) => string | number;
  mobileLayout?: "cards" | "scroll";
}

const renderCell = <T,>(column: Column<T>, row: T): ReactNode =>
  column.render
    ? column.render(row)
    : String((row as Record<string, unknown>)[String(column.key)] ?? "—");

export const DataTable = <T,>({
  columns,
  rows,
  emptyLabel = "Нет данных",
  rowClassName,
  getRowKey,
  mobileLayout = "cards",
}: DataTableProps<T>) => (
  <>
    <div
      className={cn(
        "ui-table-wrap min-w-0 max-w-full overflow-x-auto rounded-md border border-border bg-surface",
        mobileLayout === "cards" && "hidden md:block",
      )}
    >
      <table className="ui-table w-full border-collapse bg-surface text-sm">
        <thead>
          <tr className="bg-muted">
            {columns.map((column) => (
              <th
                key={String(column.key)}
                className="border-b border-border px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length > 0 ? (
            rows.map((row, rowIndex) => (
              <tr
                key={getRowKey ? getRowKey(row, rowIndex) : rowIndex}
                className={cn(
                  "transition-colors hover:bg-surface-hover",
                  rowClassName ? rowClassName(row) : undefined,
                )}
              >
                {columns.map((column) => (
                  <td
                    key={String(column.key)}
                    className="border-b border-border px-4 py-3.5 text-left text-foreground align-middle"
                  >
                    {renderCell(column, row)}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td
                className="px-4 py-8 text-center text-sm text-muted-foreground"
                colSpan={columns.length}
              >
                {emptyLabel}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>

    {mobileLayout === "cards" && (
      <div data-testid="datatable-cards" className="grid gap-3 md:hidden">
        {rows.length > 0 ? (
          rows.map((row, rowIndex) => (
            <div
              key={getRowKey ? getRowKey(row, rowIndex) : rowIndex}
              className={cn(
                "ui-datatable-card space-y-2.5 rounded-md border border-border bg-surface p-4 shadow-soft",
                rowClassName ? rowClassName(row) : undefined,
              )}
            >
              {columns.map((column) => (
                <div
                  key={String(column.key)}
                  className="flex items-start justify-between gap-3 border-b border-border pb-2 last:border-b-0 last:pb-0"
                >
                  <span className="max-w-[45%] text-xs font-medium uppercase tracking-wide text-muted-foreground break-words">
                    {column.title}
                  </span>
                  <div className="min-w-0 break-words text-right text-sm text-foreground">
                    {renderCell(column, row)}
                  </div>
                </div>
              ))}
            </div>
          ))
        ) : (
          <div className="rounded-md border border-border bg-surface px-4 py-8 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </div>
        )}
      </div>
    )}
  </>
);
