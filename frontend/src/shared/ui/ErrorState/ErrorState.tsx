import { AlertTriangle, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  homeTo?: string;
  homeLabel?: string;
  className?: string;
}

export const ErrorState = ({
  title = "Не удалось загрузить данные",
  message,
  onRetry,
  retryLabel = "Повторить",
  homeTo,
  homeLabel = "На главную",
  className,
}: ErrorStateProps) => {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-4 rounded-sm border border-danger/40 bg-danger/10 p-5 text-foreground sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-danger/30 bg-danger/15 text-danger"
          aria-hidden="true"
        >
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
      </div>

      {(onRetry || homeTo) && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {onRetry && (
            <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{retryLabel}</span>
            </Button>
          )}
          {homeTo && (
            <Link
              to={homeTo}
              className="inline-flex min-h-[36px] items-center justify-center rounded-sm border border-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {homeLabel}
            </Link>
          )}
        </div>
      )}
    </div>
  );
};
