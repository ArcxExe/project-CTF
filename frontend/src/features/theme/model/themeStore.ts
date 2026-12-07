import { create } from "zustand";

export type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "ctf_theme";

const isValidTheme = (value: unknown): value is Theme =>
  value === "light" || value === "dark";

const readStoredTheme = (): Theme => {
  try {
    if (typeof localStorage === "undefined") {
      return "light";
    }
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(stored) ? stored : "light";
  } catch {
    return "light";
  }
};

const writeStoredTheme = (theme: Theme): void => {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage quota / security errors.
  }
};

const applyThemeAttribute = (theme: Theme): void => {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
};

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
  syncTheme: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: readStoredTheme(),
  toggleTheme: () => {
    const next: Theme = get().theme === "light" ? "dark" : "light";
    writeStoredTheme(next);
    applyThemeAttribute(next);
    set({ theme: next });
  },
  syncTheme: () => {
    const theme = readStoredTheme();
    applyThemeAttribute(theme);
    set({ theme });
  },
}));
