import { create } from "zustand";

export type Theme = "light" | "dark" | "graphite" | "warm";

const THEME_STORAGE_KEY = "ctf_theme";
const VALID_THEMES: readonly Theme[] = ["light", "dark", "graphite", "warm"];

const isValidTheme = (value: unknown): value is Theme =>
  typeof value === "string" && (VALID_THEMES as readonly string[]).includes(value);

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
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  syncTheme: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: readStoredTheme(),
  setTheme: (theme) => {
    const next = isValidTheme(theme) ? theme : "light";
    writeStoredTheme(next);
    applyThemeAttribute(next);
    set({ theme: next });
  },
  toggleTheme: () => {
    const currentIndex = VALID_THEMES.indexOf(get().theme);
    const next = VALID_THEMES[(currentIndex + 1) % VALID_THEMES.length];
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
