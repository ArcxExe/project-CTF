import { useCallback, useEffect, useRef, type FocusEvent } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { cn } from "@/shared/lib/cn";

export const ERROR_TOAST_LIFETIME_MS = 7000;
export const DEFAULT_TOAST_LIFETIME_MS = 4000;
export const MAX_VISIBLE_TOASTS = 5;

const variantStyles = {
  success: {
    border: "border-emerald-500/35",
    iconClass: "text-success",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-red-500/35",
    iconClass: "text-danger",
    Icon: AlertCircle,
  },
  info: {
    border: "border-blue-500/35",
    iconClass: "text-primary",
    Icon: Info,
  },
} as const;

interface TimerEntry {
  timerId: number | null;
  remainingMs: number;
  startedAt: number | null;
  hovered: boolean;
  focused: boolean;
}

export const Toaster = () => {
  const { items, remove } = useToastStore();
  const timersRef = useRef<Map<string, TimerEntry>>(new Map());

  const startTimer = useCallback(
    (id: string, entry: TimerEntry) => {
      if (entry.timerId !== null || entry.hovered || entry.focused) {
        return;
      }
      if (entry.remainingMs <= 0) {
        timersRef.current.delete(id);
        remove(id);
        return;
      }
      entry.startedAt = Date.now();
      entry.timerId = window.setTimeout(() => {
        timersRef.current.delete(id);
        remove(id);
      }, entry.remainingMs);
    },
    [remove],
  );

  const pauseTimer = useCallback((id: string, source: "hover" | "focus") => {
    const entry = timersRef.current.get(id);
    if (!entry) {
      return;
    }
    if (source === "hover") {
      entry.hovered = true;
    } else {
      entry.focused = true;
    }
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
      if (entry.startedAt !== null) {
        const elapsed = Date.now() - entry.startedAt;
        entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
        entry.startedAt = null;
      }
    }
  }, []);

  const resumeTimer = useCallback(
    (id: string, source: "hover" | "focus") => {
      const entry = timersRef.current.get(id);
      if (!entry) {
        return;
      }
      if (source === "hover") {
        entry.hovered = false;
      } else {
        entry.focused = false;
      }
      if (!entry.hovered && !entry.focused) {
        startTimer(id, entry);
      }
    },
    [startTimer],
  );

  // One independent timer per toast: start it only for new ids so existing toasts are never restarted.
  useEffect(() => {
    const timers = timersRef.current;
    const activeIds = new Set(items.map((item) => item.id));

    items.forEach((item) => {
      if (!timers.has(item.id)) {
        const duration =
          item.variant === "error" ? ERROR_TOAST_LIFETIME_MS : DEFAULT_TOAST_LIFETIME_MS;
        const entry: TimerEntry = {
          timerId: null,
          remainingMs: duration,
          startedAt: null,
          hovered: false,
          focused: false,
        };
        timers.set(item.id, entry);
        startTimer(item.id, entry);
      }
    });

    timers.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
        }
        timers.delete(id);
      }
    });
  }, [items, startTimer]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((entry) => {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
        }
      });
      timers.clear();
    };
  }, []);

  const visibleItems = items.slice(-MAX_VISIBLE_TOASTS);

  const handleBlur = (id: string, event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    resumeTimer(id, "focus");
  };

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col gap-2.5 sm:bottom-4 sm:left-auto sm:right-4 sm:w-[360px]">
      {visibleItems.map((item) => {
        const { border, iconClass, Icon } = variantStyles[item.variant];
        const isError = item.variant === "error";
        return (
          <div
            key={item.id}
            role={isError ? "alert" : "status"}
            aria-live={isError ? "assertive" : "polite"}
            onMouseEnter={() => pauseTimer(item.id, "hover")}
            onMouseLeave={() => resumeTimer(item.id, "hover")}
            onFocus={() => pauseTimer(item.id, "focus")}
            onBlur={(event) => handleBlur(item.id, event)}
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-md border bg-surface px-4 py-3 text-sm text-foreground shadow-soft",
              border,
            )}
          >
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)} aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="leading-snug font-medium break-words">{item.title}</div>
              {item.description && (
                <p className="line-clamp-2 text-xs leading-snug text-muted-foreground break-words">
                  {item.description}
                </p>
              )}
              {item.onClick && (
                <button
                  type="button"
                  onClick={() => {
                    item.onClick?.();
                    remove(item.id);
                  }}
                  className="inline-flex items-center text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.actionLabel ?? "Открыть →"}
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Закрыть уведомление"
              onClick={() => remove(item.id)}
              className="-mr-1 -mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
