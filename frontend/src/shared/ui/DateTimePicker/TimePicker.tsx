import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import {
  MAX_DAY_MINUTES,
  formatDurationRu,
  formatMinutesToTime,
  generateEndSlots,
  generateStartSlots,
  parseTimeToMinutes,
} from "./dateTimeUtils";
import { usePopoverDismiss } from "./usePopoverDismiss";
import "./DateTimePicker.css";

export interface TimePickerProps {
  label: string;
  labelHint?: string;
  value: string;
  onChange: (nextTime: string) => void;
  mode: "start" | "end" | "any";
  startTime?: string;
  align?: "left" | "right";
  placement?: "bottom" | "top";
  placeholder?: string;
  hideLabel?: boolean;
  triggerClassName?: string;
  disabled?: boolean;
  className?: string;
}

export const TimePicker = ({
  label,
  labelHint,
  value,
  onChange,
  mode,
  startTime,
  align = "left",
  placement = "bottom",
  placeholder,
  hideLabel = false,
  triggerClassName,
  disabled = false,
  className,
}: TimePickerProps) => {
  const triggerId = useId();
  const manualInputId = useId();
  const errorId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const targetSlotRef = useRef<HTMLButtonElement>(null);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);

  const valueMin = useMemo(() => parseTimeToMinutes(value), [value]);
  const startMin = useMemo(
    () => (startTime ? parseTimeToMinutes(startTime) : null),
    [startTime],
  );

  const slots = useMemo(
    () =>
      mode === "start"
        ? generateStartSlots()
        : mode === "any"
          ? [...generateStartSlots(), MAX_DAY_MINUTES]
          : generateEndSlots(startMin ?? 0),
    [mode, startMin],
  );

  const scrollTargetSlot = useMemo(() => {
    if (valueMin === null || slots.length === 0) return null;
    if (slots.includes(valueMin)) return valueMin;
    let closest = slots[0];
    let minDiff = Math.abs(slots[0] - valueMin);
    for (const s of slots) {
      const diff = Math.abs(s - valueMin);
      if (diff < minDiff) {
        minDiff = diff;
        closest = s;
      }
    }
    return closest;
  }, [slots, valueMin]);

  const closePopover = useCallback(() => {
    setOpen(false);
  }, []);

  usePopoverDismiss({
    open,
    containerRef,
    triggerRef,
    onClose: closePopover,
  });

  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setError(null);
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    targetSlotRef.current?.scrollIntoView?.({ block: "center" });
  }, [open, scrollTargetSlot]);

  const applyManual = () => {
    const parsed = parseTimeToMinutes(draft);
    if (mode === "start") {
      if (parsed === null) {
        setError("Введите время в формате ЧЧ:ММ");
        return;
      }
      if (parsed >= MAX_DAY_MINUTES) {
        setError("Время начала должно быть раньше 23:59");
        return;
      }
    } else if (mode === "any") {
      if (parsed === null) {
        setError("Введите время в формате ЧЧ:ММ");
        return;
      }
    } else {
      if (parsed === null) {
        setError("Формат ЧЧ:ММ (например, 19:20)");
        return;
      }
      if (startMin !== null && parsed <= startMin) {
        setError(`Должно быть позже начала (${formatMinutesToTime(startMin)})`);
        return;
      }
    }
    onChange(formatMinutesToTime(parsed));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={cn("ui-field relative", className)}>
      <div className={cn("flex items-center justify-between gap-2", hideLabel && !labelHint && "sr-only")}>
        <label htmlFor={triggerId} className={cn("ui-field__label", hideLabel && "sr-only")}>
          {label}
        </label>
        {labelHint && (
          <span className="text-[11.5px] font-medium tabular-nums text-primary">
            {labelHint}
          </span>
        )}
      </div>

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((curr) => !curr);
        }}
        className={cn(
          "ui-input flex cursor-pointer items-center justify-between gap-2 text-left tabular-nums hover:border-primary",
          open && "dt-trigger--open",
          triggerClassName,
        )}
      >
        <span className={cn(!value && placeholder && "text-muted-foreground")}>
          {value || placeholder || ""}
        </span>
        <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={
            mode === "start"
              ? "Выбор времени начала"
              : mode === "any"
                ? "Выбор времени"
                : "Выбор времени окончания"
          }
          className={cn(
            "dt-popover absolute z-50 w-[244px] max-w-[calc(100vw-48px)] rounded-[14px] border border-[var(--input-border)] bg-[var(--popover-bg,var(--bg-elevated))] p-2.5 text-foreground shadow-[var(--popover-shadow,var(--shadow))]",
            placement === "top" ? "dt-popover--top bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
            align === "right" ? "left-0 sm:left-auto sm:right-0" : "left-0",
          )}
        >
          <div className="mb-2 border-b border-border pb-2">
            <label
              htmlFor={manualInputId}
              className="mb-1.5 block text-[11px] text-muted-foreground"
            >
              {mode === "start"
                ? "Своё время начала (ЧЧ:ММ)"
                : mode === "any"
                  ? "Своё время (ЧЧ:ММ)"
                  : "Своё время окончания (ЧЧ:ММ)"}
            </label>
            <div className="flex gap-1.5">
              <input
                id={manualInputId}
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={draft}
                placeholder={mode === "start" ? "18:00" : mode === "any" ? "23:59" : "19:30"}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    applyManual();
                  }
                }}
                className={cn(
                  "min-w-0 flex-1 rounded-lg border bg-[var(--input-bg)] px-2.5 py-1.5 text-[13.5px] tabular-nums text-foreground outline-none transition-colors",
                  error
                    ? "border-danger focus:border-danger"
                    : "border-[var(--input-border)] focus:border-primary",
                )}
              />
              <button
                type="button"
                onClick={applyManual}
                className="shrink-0 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                ОК
              </button>
            </div>
            {error && (
              <div id={errorId} role="alert" className="mt-1.5 text-[11px] leading-snug text-danger">
                {error}
              </div>
            )}
          </div>

          <div className="dt-slots-list flex max-h-[224px] flex-col gap-0.5 overflow-y-auto pr-0.5">
            {slots.map((slot) => {
              const formatted = formatMinutesToTime(slot);
              const isActive = slot === valueMin;
              const isScrollTarget = slot === scrollTargetSlot;
              const durationLabel =
                mode === "end" ? formatDurationRu(slot - (startMin ?? 0)) : "";

              return (
                <button
                  key={slot}
                  ref={isScrollTarget ? targetSlotRef : undefined}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onChange(formatted);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors",
                    isActive
                      ? "bg-primary/15 font-semibold text-primary"
                      : "bg-transparent text-foreground hover:bg-surface-hover",
                  )}
                >
                  <span className="tabular-nums">{formatted}</span>
                  {mode === "end" && (
                    <span
                      className={cn(
                        "text-[11.5px] font-normal tabular-nums",
                        isActive ? "text-primary/85" : "text-muted-foreground",
                      )}
                    >
                      {durationLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
