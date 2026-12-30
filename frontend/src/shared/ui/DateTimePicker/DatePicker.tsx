import { useCallback, useId, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import {
  MONTHS_RU,
  MONTHS_SHORT_RU,
  WEEKDAYS_RU,
  addDays,
  formatDisplayDate,
  isSameCalendarDay,
  parseIsoDate,
  toIsoDate,
} from "./dateTimeUtils";
import { usePopoverDismiss } from "./usePopoverDismiss";
import "./DateTimePicker.css";

export interface DatePickerProps {
  label: string;
  value: string;
  onChange: (nextDate: string) => void;
  align?: "left" | "right";
  placement?: "bottom" | "top";
  placeholder?: string;
  hideLabel?: boolean;
  triggerClassName?: string;
  disabled?: boolean;
  today?: Date;
  className?: string;
}

interface CalendarCell {
  date: Date;
  isOtherMonth: boolean;
}

export const DatePicker = ({
  label,
  value,
  onChange,
  align = "left",
  placement = "bottom",
  placeholder,
  hideLabel = false,
  triggerClassName,
  disabled = false,
  today,
  className,
}: DatePickerProps) => {
  const triggerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const todayDate = useMemo(() => {
    const base = today ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), base.getDate());
  }, [today]);

  const selectedDate = useMemo(() => parseIsoDate(value), [value]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => (selectedDate ?? todayDate).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (selectedDate ?? todayDate).getMonth());
  const [monthMode, setMonthMode] = useState(false);

  const closePopover = useCallback(() => {
    setOpen(false);
  }, []);

  usePopoverDismiss({
    open,
    containerRef,
    triggerRef,
    onClose: closePopover,
  });

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      const anchor = selectedDate ?? todayDate;
      setViewYear(anchor.getFullYear());
      setViewMonth(anchor.getMonth());
      setMonthMode(false);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const handleNav = (delta: number) => {
    if (monthMode) {
      setViewYear((y) => y + delta);
      return;
    }
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handlePickDate = (date: Date) => {
    onChange(toIsoDate(date));
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setMonthMode(false);
    setOpen(false);
  };

  const calendarCells = useMemo<CalendarCell[]>(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: CalendarCell[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({
        date: new Date(viewYear, viewMonth - 1, prevMonthDays - i),
        isOtherMonth: true,
      });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        date: new Date(viewYear, viewMonth, day),
        isOtherMonth: false,
      });
    }
    const total = startOffset + daysInMonth;
    const nextCount = (7 - (total % 7)) % 7;
    for (let day = 1; day <= nextCount; day++) {
      cells.push({
        date: new Date(viewYear, viewMonth + 1, day),
        isOtherMonth: true,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  return (
    <div ref={containerRef} className={cn("ui-field relative", className)}>
      <label htmlFor={triggerId} className={cn("ui-field__label", hideLabel && "sr-only")}>
        {label}
      </label>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleToggle}
        className={cn(
          "ui-input flex cursor-pointer items-center justify-between gap-2 text-left tabular-nums hover:border-primary",
          open && "dt-trigger--open",
          triggerClassName,
        )}
      >
        <span className={cn("truncate", !value && placeholder && "text-muted-foreground")}>
          {value ? formatDisplayDate(value) : (placeholder ?? "")}
        </span>
        <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Выбор даты"
          className={cn(
            "dt-popover absolute z-50 w-[296px] max-w-[calc(100vw-48px)] rounded-[14px] border border-[var(--input-border)] bg-[var(--popover-bg,var(--bg-elevated))] p-3.5 text-foreground shadow-[var(--popover-shadow,var(--shadow))]",
            placement === "top" ? "dt-popover--top bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
            align === "right" ? "left-0 sm:left-auto sm:right-0" : "left-0",
          )}
        >
          <div className="mb-3 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label={monthMode ? "Предыдущий год" : "Предыдущий месяц"}
              onClick={() => handleNav(-1)}
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-border bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-expanded={monthMode}
              onClick={() => setMonthMode((curr) => !curr)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-transparent px-2.5 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-surface-hover"
            >
              <span>
                {MONTHS_RU[viewMonth]} {viewYear}
              </span>
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition-transform", monthMode && "rotate-180")}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              aria-label={monthMode ? "Следующий год" : "Следующий месяц"}
              onClick={() => handleNav(1)}
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-border bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {monthMode ? (
            <div className="grid grid-cols-3 gap-1.5 py-1.5">
              {MONTHS_SHORT_RU.map((monthShort, index) => {
                const isActive = index === viewMonth;
                return (
                  <button
                    key={monthShort}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setViewMonth(index);
                      setMonthMode(false);
                    }}
                    className={cn(
                      "rounded-[9px] border px-1.5 py-2.5 text-[13px] transition-colors",
                      isActive
                        ? "border-primary bg-primary font-semibold text-primary-foreground"
                        : "border-border bg-transparent text-foreground hover:bg-surface-hover",
                    )}
                  >
                    {monthShort}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-7 gap-[3px] text-center">
                {WEEKDAYS_RU.map((day, idx) => (
                  <span
                    key={day}
                    className={cn(
                      "pb-2 pt-1 text-[11px] font-semibold uppercase",
                      idx >= 5 ? "text-danger/80" : "text-muted-foreground/75",
                    )}
                  >
                    {day}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-[3px] text-center">
                {calendarCells.map(({ date, isOtherMonth }) => {
                  const dow = date.getDay();
                  const isWeekend = dow === 0 || dow === 6;
                  const isSelected = selectedDate ? isSameCalendarDay(date, selectedDate) : false;
                  const isToday = isSameCalendarDay(date, todayDate);

                  return (
                    <button
                      key={toIsoDate(date)}
                      type="button"
                      aria-label={formatDisplayDate(toIsoDate(date))}
                      aria-pressed={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => handlePickDate(date)}
                      className={cn(
                        "relative h-[34px] rounded-[9px] text-[13px] font-medium tabular-nums transition-colors",
                        isSelected
                          ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                          : isOtherMonth
                            ? "text-muted-foreground opacity-55 hover:bg-surface-hover"
                            : isWeekend
                              ? "text-danger hover:bg-surface-hover"
                              : "text-foreground hover:bg-surface-hover",
                      )}
                    >
                      {date.getDate()}
                      {isToday && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "pointer-events-none absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full",
                            isSelected ? "bg-primary-foreground" : "bg-primary",
                          )}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="mt-3 flex gap-1.5 border-t border-border pt-2.5">
            {(
              [
                { label: "Сегодня", offset: 0 },
                { label: "Завтра", offset: 1 },
                { label: "+1 нед.", offset: 7 },
              ] as const
            ).map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handlePickDate(addDays(todayDate, chip.offset))}
                className="flex-1 rounded-lg border border-border bg-[var(--input-bg)] px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/15 hover:text-primary"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
