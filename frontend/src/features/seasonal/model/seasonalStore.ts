import { create } from "zustand";
import {
  getActiveSeason,
  normalizeLegacyWinterKey,
  type ActiveSeason,
  type SeasonalEffect,
} from "@/features/seasonal/lib/season";

export const SEASONAL_DISABLED_KEY = "ctf_seasonal_disabled";
export const LEGACY_SNOW_DISABLED_SEASON_KEY = "ctf_snow_disabled_season";

export type DisabledSeasonsMap = Partial<Record<SeasonalEffect, string>>;

const readDisabledSeasons = (): DisabledSeasonsMap | undefined => {
  try {
    if (typeof localStorage === "undefined") {
      return undefined;
    }

    const result: DisabledSeasonsMap = {};
    const raw = localStorage.getItem(SEASONAL_DISABLED_KEY);
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const record = parsed as Record<string, unknown>;
          if (typeof record.spring === "string" && record.spring.trim()) {
            result.spring = record.spring.trim();
          }
          if (typeof record.autumn === "string" && record.autumn.trim()) {
            result.autumn = record.autumn.trim();
          }
          if (typeof record.winter === "string" && record.winter.trim()) {
            result.winter = record.winter.trim();
          }
        }
      } catch {
        // Ignore malformed JSON and fall back to legacy key / empty map.
      }
    }

    if (!result.winter) {
      const legacyWinter = normalizeLegacyWinterKey(
        localStorage.getItem(LEGACY_SNOW_DISABLED_SEASON_KEY),
      );
      if (legacyWinter) {
        result.winter = legacyWinter;
      }
    }

    return result;
  } catch {
    return undefined;
  }
};

const writeDisabledSeasons = (
  map: DisabledSeasonsMap,
  clearLegacyWinter: boolean,
): void => {
  try {
    if (typeof localStorage === "undefined") {
      return;
    }
    const clean: DisabledSeasonsMap = {};
    if (map.spring) clean.spring = map.spring;
    if (map.autumn) clean.autumn = map.autumn;
    if (map.winter) clean.winter = map.winter;

    if (Object.keys(clean).length === 0) {
      localStorage.removeItem(SEASONAL_DISABLED_KEY);
    } else {
      localStorage.setItem(SEASONAL_DISABLED_KEY, JSON.stringify(clean));
    }

    if (clearLegacyWinter) {
      localStorage.removeItem(LEGACY_SNOW_DISABLED_SEASON_KEY);
    }
  } catch {
    // Ignore storage quota / security errors.
  }
};

const computeState = (season: ActiveSeason | null, disabledByEffect: DisabledSeasonsMap) => {
  const activeSeason = season?.effect ?? null;
  const seasonKey = season?.key ?? null;
  const isSeasonActive = season !== null;
  const isEnabled =
    season !== null && disabledByEffect[season.effect] !== season.key;
  return { activeSeason, seasonKey, isSeasonActive, disabledByEffect, isEnabled };
};

interface SeasonalState {
  activeSeason: SeasonalEffect | null;
  seasonKey: string | null;
  isSeasonActive: boolean;
  disabledByEffect: DisabledSeasonsMap;
  isEnabled: boolean;
  setEnabled: (enabled: boolean, now?: Date) => void;
  toggleEffect: (now?: Date) => void;
  syncSeason: (now?: Date) => void;
}

const initialSeason = getActiveSeason();
const initialDisabled = readDisabledSeasons() ?? {};

export const useSeasonalStore = create<SeasonalState>((set, get) => ({
  ...computeState(initialSeason, initialDisabled),
  setEnabled: (enabled, now = new Date()) => {
    const season = getActiveSeason(now);
    if (!season) {
      set(computeState(null, get().disabledByEffect));
      return;
    }

    const nextDisabled: DisabledSeasonsMap = { ...get().disabledByEffect };
    if (enabled) {
      delete nextDisabled[season.effect];
    } else {
      nextDisabled[season.effect] = season.key;
    }

    writeDisabledSeasons(nextDisabled, season.effect === "winter");
    set(computeState(season, nextDisabled));
  },
  toggleEffect: (now = new Date()) => {
    const season = getActiveSeason(now);
    if (!season) {
      set(computeState(null, get().disabledByEffect));
      return;
    }

    const currentlyEnabled = get().disabledByEffect[season.effect] !== season.key;
    get().setEnabled(!currentlyEnabled, now);
  },
  syncSeason: (now = new Date()) => {
    const season = getActiveSeason(now);
    const stored = readDisabledSeasons();
    const disabledByEffect = stored === undefined ? get().disabledByEffect : stored;
    set(computeState(season, disabledByEffect));
  },
}));
