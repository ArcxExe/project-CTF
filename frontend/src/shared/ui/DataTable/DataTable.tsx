import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import "./DataTable.css";

export interface Column<T> {
  key: keyof T | string;
  title: string;
  render?: (row: T) => ReactNode;
}

export type RowKey = string | number;

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  emptyLabel?: string;
  rowClassName?: (row: T) => string;
  getRowKey?: (row: T, index: number) => RowKey;
  mobileLayout?: "cards" | "scroll";
  selectable?: boolean;
  selectedKeys?: Set<RowKey>;
  onSelectionChange?: (next: Set<RowKey>) => void;
  isRowSelectable?: (row: T) => boolean;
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
  selectable = false,
  selectedKeys,
  onSelectionChange,
  isRowSelectable,
}: DataTableProps<T>) => {
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
  const mobileAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  const resolveKey = (row: T, index: number): RowKey =>
    getRowKey ? getRowKey(row, index) : index;

  const canSelectRow = (row: T): boolean =>
    isRowSelectable ? isRowSelectable(row) : true;

  const selectableKeys = selectable
    ? rows
        .map((row, index) => ({ row, key: resolveKey(row, index) }))
        .filter(({ row }) => canSelectRow(row))
        .map(({ key }) => key)
    : [];

  const activeSelectedKeys = selectedKeys ?? new Set<RowKey>();
  const selectedOnScreenCount = selectableKeys.filter((key) =>
    activeSelectedKeys.has(key),
  ).length;
  const allSelected =
    selectableKeys.length > 0 && selectedOnScreenCount === selectableKeys.length;
  const isIndeterminate =
    selectedOnScreenCount > 0 && selectedOnScreenCount < selectableKeys.length;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = isIndeterminate;
    }
    if (mobileAllCheckboxRef.current) {
      mobileAllCheckboxRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  const handleToggleAll = () => {
    if (!onSelectionChange || selectableKeys.length === 0) return;
    const next = new Set(activeSelectedKeys);
    if (allSelected) {
      selectableKeys.forEach((key) => next.delete(key));
    } else {
      selectableKeys.forEach((key) => next.add(key));
    }
    onSelectionChange(next);
  };

  const handleToggleRow = (key: RowKey) => {
    if (!onSelectionChange) return;
    const next = new Set(activeSelectedKeys);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectionChange(next);
  };

  const totalColSpan = selectable ? columns.length + 1 : columns.length;

  return (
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
              {selectable && (
                <th className="w-11 border-b border-border px-3 py-3 text-center">
                  <input
                    ref={headerCheckboxRef}
                    type="checkbox"
                    aria-label="Выбрать все на странице"
                    className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                    checked={allSelected}
                    disabled={selectableKeys.length === 0}
                    onChange={handleToggleAll}
                  />
                </th>
              )}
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
              rows.map((row, rowIndex) => {
                const rowKey = resolveKey(row, rowIndex);
                const rowSelectable = canSelectRow(row);
                const isSelected = selectable && activeSelectedKeys.has(rowKey);
                return (
                  <tr
                    key={rowKey}
                    className={cn(
                      "transition-colors hover:bg-surface-hover",
                      isSelected && "bg-primary/5",
                      rowClassName ? rowClassName(row) : undefined,
                    )}
                  >
                    {selectable && (
                      <td className="w-11 border-b border-border px-3 py-3.5 text-center align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать строку ${rowKey}`}
                          className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                          checked={isSelected}
                          disabled={!rowSelectable}
                          onChange={() => handleToggleRow(rowKey)}
                        />
                      </td>
                    )}
                    {columns.map((column) => (
                      <td
                        key={String(column.key)}
                        className="border-b border-border px-4 py-3.5 text-left text-foreground align-middle"
                      >
                        {renderCell(column, row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                  colSpan={totalColSpan}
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
          {selectable && rows.length > 0 && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border bg-muted px-4 py-2.5 text-xs font-medium text-foreground">
              <input
                ref={mobileAllCheckboxRef}
                type="checkbox"
                aria-label="Выбрать все карточки"
                className="h-4 w-4 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                checked={allSelected}
                disabled={selectableKeys.length === 0}
                onChange={handleToggleAll}
              />
              <span>Выбрать все на странице</span>
            </label>
          )}
          {rows.length > 0 ? (
            rows.map((row, rowIndex) => {
              const rowKey = resolveKey(row, rowIndex);
              const rowSelectable = canSelectRow(row);
              const isSelected = selectable && activeSelectedKeys.has(rowKey);
              return (
                <div
                  key={rowKey}
                  className={cn(
                    "ui-datatable-card space-y-2.5 rounded-md border border-border bg-surface p-4 shadow-soft",
                    isSelected && "border-primary bg-primary/5",
                    rowClassName ? rowClassName(row) : undefined,
                  )}
                >
                  {selectable && (
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать карточку ${rowKey}`}
                          className="h-4 w-4 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                          checked={isSelected}
                          disabled={!rowSelectable}
                          onChange={() => handleToggleRow(rowKey)}
                        />
                        <span>{isSelected ? "Выбрано" : "Выбрать"}</span>
                      </label>
                    </div>
                  )}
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
              );
            })
          ) : (
            <div className="rounded-md border border-border bg-surface px-4 py-8 text-center text-sm text-muted-foreground">
              {emptyLabel}
            </div>
          )}
        </div>
      )}
    </>
  );
};
