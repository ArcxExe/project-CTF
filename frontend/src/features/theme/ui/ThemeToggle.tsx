import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { useThemeStore } from "@/features/theme/model/themeStore";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggle = ({ compact = false, className }: ThemeToggleProps) => {
  const { theme, toggleTheme, syncTheme } = useThemeStore();

  useEffect(() => {
    syncTheme();
  }, [syncTheme]);

  const Icon = theme === "light" ? Sun : Moon;

  return (
    <Button
      type="button"
      variant="ghost"
      aria-label="Переключить тему"
      onClick={toggleTheme}
      className={cn(compact && "h-10 w-10 min-h-0 px-0", className)}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!compact && <span>Тема: {theme === "light" ? "светлая" : "тёмная"}</span>}
    </Button>
  );
};
