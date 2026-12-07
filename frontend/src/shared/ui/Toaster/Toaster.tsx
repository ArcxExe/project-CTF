import { useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { cn } from "@/shared/lib/cn";

const TOAST_LIFETIME_MS = 3000;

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

export const Toaster = () => {
  const { items, remove } = useToastStore();
  const timersRef = useRef<Map<string, number>>(new Map());

  // One independent timer per toast: start it only for new ids so existing toasts are never restarted.
  useEffect(() => {
    const timers = timersRef.current;
    const activeIds = new Set(items.map((item) => item.id));

    items.forEach((item) => {
      if (!timers.has(item.id)) {
        const timerId = window.setTimeout(() => {
          timers.delete(item.id);
          remove(item.id);
        }, TOAST_LIFETIME_MS);
        timers.set(item.id, timerId);
      }
    });

    timers.forEach((timerId, id) => {
      if (!activeIds.has(id)) {
        window.clearTimeout(timerId);
        timers.delete(id);
      }
    });
  }, [items, remove]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col gap-2.5 sm:bottom-4 sm:left-auto sm:right-4 sm:w-[360px]"
    >
      {items.map((item) => {
        const { border, iconClass, Icon } = variantStyles[item.variant];
        return (
          <div
            key={item.id}
            role="status"
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-md border bg-surface px-4 py-3 text-sm text-foreground shadow-soft",
              border,
            )}
          >
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)} aria-hidden="true" />
            <span className="min-w-0 flex-1 leading-snug break-words">{item.title}</span>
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
