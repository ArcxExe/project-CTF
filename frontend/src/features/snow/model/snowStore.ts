import { create } from "zustand";
import { getSnowSeasonKey } from "@/features/snow/lib/snowSeason";

export const SNOW_DISABLED_SEASON_KEY = "ctf_snow_disabled_season";

const readDisabledSeason = (): string | null | undefined => {
  try {
    if (typeof localStorage === "undefined") {
      return undefined;
    }
    return localStorage.getItem(SNOW_DISABLED_SEASON_KEY);
  } catch {
    return undefined;
  }
};

const writeDisabledSeason = (seasonKey: string | null): void => {
  try {
    if (typeof localStorage === "undefined") {
      return;
    }
    if (seasonKey === null) {
      localStorage.removeItem(SNOW_DISABLED_SEASON_KEY);
    } else {
      localStorage.setItem(SNOW_DISABLED_SEASON_KEY, seasonKey);
    }
  } catch {
    // Ignore storage quota / security errors.
  }
};

const computeState = (seasonKey: string | null, disabledSeason: string | null) => {
  const isSeasonActive = seasonKey !== null;
  const isEnabled = isSeasonActive && disabledSeason !== seasonKey;
  return { seasonKey, isSeasonActive, disabledSeason, isEnabled };
};

interface SnowState {
  seasonKey: string | null;
  isSeasonActive: boolean;
  disabledSeason: string | null;
  isEnabled: boolean;
  setEnabled: (enabled: boolean, now?: Date) => void;
  toggleSnow: (now?: Date) => void;
  syncSeason: (now?: Date) => void;
}

const initialSeasonKey = getSnowSeasonKey();
const initialDisabledSeason = readDisabledSeason() ?? null;

export const useSnowStore = create<SnowState>((set, get) => ({
  ...computeState(initialSeasonKey, initialDisabledSeason),
  setEnabled: (enabled, now = new Date()) => {
    const seasonKey = getSnowSeasonKey(now);
    if (seasonKey === null) {
      set(computeState(null, get().disabledSeason));
      return;
    }

    const nextDisabledSeason = enabled ? null : seasonKey;
    writeDisabledSeason(nextDisabledSeason);
    set(computeState(seasonKey, nextDisabledSeason));
  },
  toggleSnow: (now = new Date()) => {
    const seasonKey = getSnowSeasonKey(now);
    if (seasonKey === null) {
      set(computeState(null, get().disabledSeason));
      return;
    }

    const currentlyEnabled = get().disabledSeason !== seasonKey;
    get().setEnabled(!currentlyEnabled, now);
  },
  syncSeason: (now = new Date()) => {
    const seasonKey = getSnowSeasonKey(now);
    const stored = readDisabledSeason();
    const disabledSeason = stored === undefined ? get().disabledSeason : stored;
    set(computeState(seasonKey, disabledSeason));
  },
}));
