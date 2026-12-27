import { Snowflake } from "lucide-react";
import { useSnowStore } from "@/features/snow/model/snowStore";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

export type SnowToggleVariant = "full" | "compact" | "icon";

interface SnowToggleProps {
  variant?: SnowToggleVariant;
  className?: string;
}

export const SnowToggle = ({ variant = "full", className }: SnowToggleProps) => {
  const { isSeasonActive, isEnabled, toggleSnow } = useSnowStore();

  if (!isSeasonActive) {
    return null;
  }

  const label = isEnabled ? "Выключить снег" : "Включить снег";
  const title = isEnabled
    ? "Снег включён — нажмите, чтобы выключить"
    : "Снег выключен — нажмите, чтобы включить";

  if (variant === "icon") {
    return (
      <Button
        type="button"
        variant="ghost"
        aria-pressed={isEnabled}
        aria-label={label}
        title={title}
        onClick={() => toggleSnow()}
        className={cn(
          "h-10 w-10 min-h-0 px-0",
          isEnabled ? "text-primary" : "text-muted-foreground",
          className,
        )}
      >
        <Snowflake className="block h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
    );
  }

  const isCompact = variant === "compact";

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-bg",
        isCompact ? "p-0.5" : "p-1",
        className,
      )}
    >
      <button
        type="button"
        aria-pressed={isEnabled}
        aria-label={label}
        title={title}
        onClick={() => toggleSnow()}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-bg",
          isCompact ? "h-7 w-7 sm:h-8 sm:w-8" : "h-9 w-9",
          isEnabled
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
        )}
      >
        <Snowflake className="block h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
};
