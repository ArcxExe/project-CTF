export type PosterThemeId = "aurora" | "neon" | "gold" | "ice";

export interface PosterTheme {
  id: PosterThemeId;
  label: string;
  gradient: readonly [string, string, string];
  orbs: readonly [string, string];
  accent: string;
}

export const POSTER_THEMES: Record<PosterThemeId, PosterTheme> = {
  aurora: {
    id: "aurora",
    label: "Аврора",
    gradient: ["#0b1026", "#143652", "#0f766e"],
    orbs: ["#14b8a6", "#6366f1"],
    accent: "#5eead4",
  },
  neon: {
    id: "neon",
    label: "Неон",
    gradient: ["#160a2a", "#4c1d95", "#be185d"],
    orbs: ["#ec4899", "#8b5cf6"],
    accent: "#f9a8d4",
  },
  gold: {
    id: "gold",
    label: "Золото Додепа",
    gradient: ["#1b1206", "#451a03", "#92400e"],
    orbs: ["#f59e0b", "#fb7185"],
    accent: "#fcd34d",
  },
  ice: {
    id: "ice",
    label: "Лёд",
    gradient: ["#081529", "#1e3a8a", "#0284c7"],
    orbs: ["#38bdf8", "#818cf8"],
    accent: "#bae6fd",
  },
};

export const POSTER_THEME_IDS: readonly PosterThemeId[] = [
  "aurora",
  "neon",
  "gold",
  "ice",
];
