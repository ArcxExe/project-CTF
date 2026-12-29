import type { SseConnectionStatus } from "@/shared/api/client";
import { cn } from "@/shared/lib/cn";

export interface LiveStatusBadgeProps {
  status: SseConnectionStatus;
  className?: string;
}

const statusConfig: Record<
  SseConnectionStatus,
  {
    label: string;
    containerClass: string;
    dotClass: string;
    pingClass?: string;
  }
> = {
  online: {
    label: "Live · SSE",
    containerClass: "bg-success/15 text-success border-success/30",
    dotClass: "bg-success",
    pingClass: "bg-success",
  },
  polling: {
    label: "Polling",
    containerClass: "bg-warning/15 text-warning border-warning/30",
    dotClass: "bg-warning",
  },
  reconnecting: {
    label: "Переподключение…",
    containerClass: "bg-danger/15 text-danger border-danger/30",
    dotClass: "bg-danger",
    pingClass: "bg-danger",
  },
  connecting: {
    label: "Подключение…",
    containerClass: "bg-muted text-muted-foreground border-border",
    dotClass: "bg-muted-foreground",
  },
};

export const LiveStatusBadge = ({ status, className }: LiveStatusBadgeProps) => {
  const config = statusConfig[status];

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex min-h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        config.containerClass,
        className,
      )}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {config.pingClass && (
          <span
            className={cn(
              "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 motion-reduce:animate-none",
              config.pingClass,
            )}
          />
        )}
        <span className={cn("relative inline-flex h-2 w-2 rounded-full", config.dotClass)} />
      </span>
      <span>{config.label}</span>
    </span>
  );
};
