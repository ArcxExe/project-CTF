import { Flower2, Leaf, Snowflake } from "lucide-react";
import type { SeasonalEffect } from "@/features/seasonal/lib/season";
import { useSeasonalStore } from "@/features/seasonal/model/seasonalStore";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

export type SeasonalToggleVariant = "full" | "compact" | "icon";

interface SeasonalToggleProps {
  variant?: SeasonalToggleVariant;
  className?: string;
}

const SEASON_META: Record<
  SeasonalEffect,
  {
    Icon: typeof Snowflake;
    disableLabel: string;
    enableLabel: string;
    enabledTitle: string;
    disabledTitle: string;
  }
> = {
  spring: {
    Icon: Flower2,
    disableLabel: "Выключить лепестки",
    enableLabel: "Включить лепестки",
    enabledTitle: "Лепестки сакуры включены — нажмите, чтобы выключить",
    disabledTitle: "Лепестки сакуры выключены — нажмите, чтобы включить",
  },
  winter: {
    Icon: Snowflake,
    disableLabel: "Выключить снег",
    enableLabel: "Включить снег",
    enabledTitle: "Снег включён — нажмите, чтобы выключить",
    disabledTitle: "Снег выключен — нажмите, чтобы включить",
  },
  autumn: {
    Icon: Leaf,
    disableLabel: "Выключить листья",
    enableLabel: "Включить листья",
    enabledTitle: "Листопад включён — нажмите, чтобы выключить",
    disabledTitle: "Листопад выключен — нажмите, чтобы включить",
  },
};

export const SeasonalToggle = ({
  variant = "full",
  className,
}: SeasonalToggleProps) => {
  const { activeSeason, isEnabled, toggleEffect } = useSeasonalStore();

  if (!activeSeason) {
    return null;
  }

  const meta = SEASON_META[activeSeason];
  const Icon = meta.Icon;
  const label = isEnabled ? meta.disableLabel : meta.enableLabel;
  const title = isEnabled ? meta.enabledTitle : meta.disabledTitle;

  if (variant === "icon") {
    return (
      <Button
        type="button"
        variant="ghost"
        aria-pressed={isEnabled}
        aria-label={label}
        title={title}
        onClick={() => toggleEffect()}
        className={cn(
          "h-10 w-10 min-h-0 px-0",
          isEnabled ? "text-primary" : "text-muted-foreground",
          className,
        )}
      >
        <Icon className="block h-4 w-4 shrink-0" aria-hidden="true" />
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
        onClick={() => toggleEffect()}
        className={cn(
          "inline-flex items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-bg",
          isCompact ? "h-7 w-7 sm:h-8 sm:w-8" : "h-9 w-9",
          isEnabled
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
        )}
      >
        <Icon className="block h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  );
};
