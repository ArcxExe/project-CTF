export type SeasonalEffect = "spring" | "autumn" | "winter";

export interface ActiveSeason {
  effect: SeasonalEffect;
  key: string;
}

export function getActiveSeason(date: Date = new Date()): ActiveSeason | null {
  const month = date.getMonth();
  const year = date.getFullYear();

  if (month === 2 || month === 3) {
    return { effect: "spring", key: `spring-${year}` };
  }
  if (month === 9 || month === 10) {
    return { effect: "autumn", key: `autumn-${year}` };
  }
  if (month === 11) {
    return { effect: "winter", key: `winter-${year}-${year + 1}` };
  }
  if (month === 0) {
    return { effect: "winter", key: `winter-${year - 1}-${year}` };
  }
  return null;
}

export function normalizeLegacyWinterKey(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.startsWith("winter-") ? trimmed : `winter-${trimmed}`;
}
