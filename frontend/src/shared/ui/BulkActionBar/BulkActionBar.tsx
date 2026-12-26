import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

export interface BulkActionBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  children?: ReactNode;
  className?: string;
}

export const BulkActionBar = ({
  selectedCount,
  onClearSelection,
  children,
  className,
}: BulkActionBarProps) => {
  if (selectedCount <= 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Массовые действия"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/40 bg-primary/5 px-4 py-3 text-sm text-foreground",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold tabular-nums">
          Выбрано: {selectedCount}
        </span>
        {children && (
          <div className="flex flex-wrap items-center gap-2">{children}</div>
        )}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onClearSelection}
      >
        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Снять выделение</span>
      </Button>
    </div>
  );
};
