import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import "./DataTable.css";

type SortPrimitive = string | number | null | undefined;
type SortDirection = "asc" | "desc";
type TableDensity = "comfortable" | "compact";

export interface Column<T> {
  key: keyof T | string;
  title: string;
  render?: (row: T) => ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => SortPrimitive;
  align?: "left" | "center" | "right";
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
  stickyHeader?: boolean;
  densityToggle?: boolean;
  defaultDensity?: TableDensity;
  maxHeightClassName?: string;
}

const ruCollator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

const ALIGN_CLASS_MAP: Record<"left" | "center" | "right", string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

const renderCell = <T,>(column: Column<T>, row: T): ReactNode =>
  column.render
    ? column.render(row)
    : String((row as Record<string, unknown>)[String(column.key)] ?? "—");

const getSortPrimitive = <T,>(column: Column<T>, row: T): SortPrimitive => {
  if (column.sortValue) {
    return column.sortValue(row);
  }
  const raw = (row as Record<string, unknown>)[String(column.key)];
  if (raw === null || raw === undefined) return raw;
  if (typeof raw === "number" || typeof raw === "string") return raw;
  return String(raw);
};

const compareSortValues = (
  a: SortPrimitive,
  b: SortPrimitive,
  direction: SortDirection,
): number => {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  let diff: number;
  if (typeof a === "number" && typeof b === "number") {
    diff = a - b;
  } else {
    diff = ruCollator.compare(String(a), String(b));
  }
  return direction === "asc" ? diff : -diff;
};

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
  stickyHeader = true,
  densityToggle = false,
  defaultDensity = "comfortable",
  maxHeightClassName,
}: DataTableProps<T>) => {
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
  const mobileAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [sortState, setSortState] = useState<{ key: string; direction: SortDirection } | null>(
    null,
  );
  const [density, setDensity] = useState<TableDensity>(defaultDensity);

  const sortedRows = useMemo(() => {
    if (!sortState) return rows;
    const column = columns.find((col) => String(col.key) === sortState.key);
    if (!column || !column.sortable) return rows;
    return [...rows].sort((rowA, rowB) =>
      compareSortValues(
        getSortPrimitive(column, rowA),
        getSortPrimitive(column, rowB),
        sortState.direction,
      ),
    );
  }, [columns, rows, sortState]);

  const handleSortToggle = (columnKey: string) => {
    setSortState((prev) => {
      if (!prev || prev.key !== columnKey) {
        return { key: columnKey, direction: "asc" };
      }
      if (prev.direction === "asc") {
        return { key: columnKey, direction: "desc" };
      }
      return null;
    });
  };

  const resolveKey = (row: T, index: number): RowKey =>
    getRowKey ? getRowKey(row, index) : index;

  const canSelectRow = (row: T): boolean =>
    isRowSelectable ? isRowSelectable(row) : true;

  const selectableKeys = selectable
    ? sortedRows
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
  const cellPaddingY = density === "compact" ? "py-2" : "py-3.5";
  const stickyThClasses = stickyHeader ? "sticky top-0 z-10 bg-muted" : undefined;

  return (
    <>
      {densityToggle && (
        <div
          className={cn(
            "mb-2 items-center justify-end gap-1",
            mobileLayout === "cards" ? "hidden md:flex" : "flex",
          )}
          role="group"
          aria-label="Плотность таблицы"
        >
          <button
            type="button"
            aria-pressed={density === "comfortable"}
            onClick={() => setDensity("comfortable")}
            className={cn(
              "rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors",
              density === "comfortable"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-surface text-muted-foreground hover:bg-surface-hover",
            )}
          >
            Обычная
          </button>
          <button
            type="button"
            aria-pressed={density === "compact"}
            onClick={() => setDensity("compact")}
            className={cn(
              "rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors",
              density === "compact"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-surface text-muted-foreground hover:bg-surface-hover",
            )}
          >
            Компактная
          </button>
        </div>
      )}

      <div
        className={cn(
          "ui-table-wrap min-w-0 max-w-full overflow-x-auto rounded-md border border-border bg-surface",
          maxHeightClassName && [maxHeightClassName, "overflow-y-auto"],
          mobileLayout === "cards" && "hidden md:block",
        )}
      >
        <table className="ui-table w-full border-collapse bg-surface text-sm">
          <thead>
            <tr className="bg-muted">
              {selectable && (
                <th
                  className={cn(
                    "w-11 border-b border-border px-3 py-3 text-center",
                    stickyThClasses,
                  )}
                >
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
              {columns.map((column) => {
                const colKey = String(column.key);
                const alignClass = ALIGN_CLASS_MAP[column.align ?? "left"];
                const isActiveSort = sortState?.key === colKey;
                const ariaSort = column.sortable
                  ? isActiveSort
                    ? sortState.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                  : undefined;

                return (
                  <th
                    key={colKey}
                    aria-sort={ariaSort}
                    className={cn(
                      "border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground",
                      alignClass,
                      stickyThClasses,
                    )}
                  >
                    {column.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSortToggle(colKey)}
                        className={cn(
                          "inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground",
                          column.align === "right" && "flex-row-reverse",
                        )}
                      >
                        <span>{column.title}</span>
                        {isActiveSort ? (
                          sortState.direction === "asc" ? (
                            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown
                            className="h-3.5 w-3.5 shrink-0 opacity-60"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ) : (
                      column.title
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length > 0 ? (
              sortedRows.map((row, rowIndex) => {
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
                      <td
                        className={cn(
                          "w-11 border-b border-border px-3 text-center align-middle",
                          cellPaddingY,
                        )}
                      >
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
                        className={cn(
                          "border-b border-border px-4 text-foreground align-middle",
                          ALIGN_CLASS_MAP[column.align ?? "left"],
                          cellPaddingY,
                        )}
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
          {selectable && sortedRows.length > 0 && (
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
          {sortedRows.length > 0 ? (
            sortedRows.map((row, rowIndex) => {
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
