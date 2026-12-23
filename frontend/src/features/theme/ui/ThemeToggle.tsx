import { useEffect } from "react";
import { Diamond, Flame, Moon, Sun, type LucideIcon } from "lucide-react";
import { useThemeStore, type Theme } from "@/features/theme/model/themeStore";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

interface ThemeOption {
  id: Theme;
  label: string;
  Icon: LucideIcon;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  { id: "warm", label: "Тёплый уголь", Icon: Flame },
  { id: "graphite", label: "Графит", Icon: Diamond },
  { id: "dark", label: "Ночная (старая)", Icon: Moon },
  { id: "light", label: "Светлая", Icon: Sun },
];

export type ThemeToggleVariant = "full" | "compact" | "cycle";

interface ThemeToggleProps {
  variant?: ThemeToggleVariant;
  compact?: boolean;
  className?: string;
}

export const ThemeToggle = ({
  variant,
  compact = false,
  className,
}: ThemeToggleProps) => {
  const { theme, setTheme, toggleTheme, syncTheme } = useThemeStore();

  useEffect(() => {
    syncTheme();
  }, [syncTheme]);

  const resolvedVariant: ThemeToggleVariant = variant ?? (compact ? "compact" : "full");

  if (resolvedVariant === "cycle") {
    const current = THEME_OPTIONS.find((option) => option.id === theme) ?? THEME_OPTIONS[3];
    const CurrentIcon = current.Icon;

    return (
      <Button
        type="button"
        variant="ghost"
        aria-label={`Переключить тему (сейчас: ${current.label})`}
        title={`Тема: ${current.label}`}
        onClick={toggleTheme}
        className={cn("h-10 w-10 min-h-0 px-0", className)}
      >
        <CurrentIcon className="block h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
    );
  }

  const isCompact = resolvedVariant === "compact";

  return (
    <div
      role="radiogroup"
      aria-label="Выбор темы"
      className={cn(
        "rounded-full border border-border bg-bg",
        isCompact ? "inline-grid shrink-0 grid-cols-4 gap-0.5 p-0.5" : "grid w-full grid-cols-4 gap-1 p-1",
        className,
      )}
    >
      {THEME_OPTIONS.map(({ id, label, Icon }) => {
        const isActive = theme === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={label}
            title={label}
            onClick={() => setTheme(id)}
            className={cn(
              "inline-flex items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-bg",
              isCompact ? "h-7 w-7 sm:h-8 sm:w-8" : "h-9 w-full",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Icon className="block h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
};
