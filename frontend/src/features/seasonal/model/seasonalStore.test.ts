import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LEGACY_SNOW_DISABLED_SEASON_KEY,
  SEASONAL_DISABLED_KEY,
  useSeasonalStore,
} from "./seasonalStore";

describe("useSeasonalStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useSeasonalStore.setState({
      activeSeason: null,
      seasonKey: null,
      isSeasonActive: false,
      disabledByEffect: {},
      isEnabled: false,
    });
  });

  it("enables autumn in October-November and winter in December-January by default", () => {
    useSeasonalStore.getState().syncSeason(new Date(2026, 9, 18, 12, 0, 0));
    expect(useSeasonalStore.getState().activeSeason).toBe("autumn");
    expect(useSeasonalStore.getState().seasonKey).toBe("autumn-2026");
    expect(useSeasonalStore.getState().isSeasonActive).toBe(true);
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    useSeasonalStore.getState().syncSeason(new Date(2026, 11, 28, 12, 0, 0));
    expect(useSeasonalStore.getState().activeSeason).toBe("winter");
    expect(useSeasonalStore.getState().seasonKey).toBe("winter-2026-2027");
    expect(useSeasonalStore.getState().isSeasonActive).toBe(true);
    expect(useSeasonalStore.getState().isEnabled).toBe(true);
  });

  it("stays disabled outside seasons even if setEnabled(true) is called", () => {
    const outOfSeasonDates = [
      new Date(2026, 1, 1, 0, 0, 0),
      new Date(2026, 6, 15, 12, 0, 0),
      new Date(2026, 8, 30, 23, 59, 59),
    ];

    for (const date of outOfSeasonDates) {
      useSeasonalStore.getState().syncSeason(date);
      expect(useSeasonalStore.getState().activeSeason).toBeNull();
      expect(useSeasonalStore.getState().isSeasonActive).toBe(false);
      expect(useSeasonalStore.getState().isEnabled).toBe(false);

      useSeasonalStore.getState().setEnabled(true, date);
      expect(useSeasonalStore.getState().isEnabled).toBe(false);
    }
  });

  it("stores spring, autumn, and winter dismissals independently and resets next year", () => {
    const mar2026 = new Date(2026, 2, 20, 12, 0, 0);
    const apr2026 = new Date(2026, 3, 25, 12, 0, 0);
    const oct2026 = new Date(2026, 9, 18, 12, 0, 0);
    const nov2026 = new Date(2026, 10, 25, 12, 0, 0);
    const dec2026 = new Date(2026, 11, 5, 12, 0, 0);
    const jan2027 = new Date(2027, 0, 15, 12, 0, 0);
    const mar2027 = new Date(2027, 2, 1, 0, 0, 0);
    const oct2027 = new Date(2027, 9, 1, 0, 0, 0);
    const dec2027 = new Date(2027, 11, 1, 0, 0, 0);

    // Disable spring 2026
    useSeasonalStore.getState().syncSeason(mar2026);
    expect(useSeasonalStore.getState().activeSeason).toBe("spring");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);
    useSeasonalStore.getState().toggleEffect(mar2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Still disabled in April 2026
    useSeasonalStore.getState().syncSeason(apr2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Autumn 2026 is still enabled
    useSeasonalStore.getState().syncSeason(oct2026);
    expect(useSeasonalStore.getState().activeSeason).toBe("autumn");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    // Disable autumn 2026
    useSeasonalStore.getState().toggleEffect(oct2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Still disabled in November 2026
    useSeasonalStore.getState().syncSeason(nov2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Winter 2026-2027 is still enabled!
    useSeasonalStore.getState().syncSeason(dec2026);
    expect(useSeasonalStore.getState().activeSeason).toBe("winter");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    // Disable winter 2026-2027
    useSeasonalStore.getState().setEnabled(false, dec2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Still disabled in January 2027
    useSeasonalStore.getState().syncSeason(jan2027);
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // All three automatically reappear next year
    useSeasonalStore.getState().syncSeason(mar2027);
    expect(useSeasonalStore.getState().activeSeason).toBe("spring");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    useSeasonalStore.getState().syncSeason(oct2027);
    expect(useSeasonalStore.getState().activeSeason).toBe("autumn");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    useSeasonalStore.getState().syncSeason(dec2027);
    expect(useSeasonalStore.getState().activeSeason).toBe("winter");
    expect(useSeasonalStore.getState().isEnabled).toBe(true);
  });

  it("respects and clears legacy ctf_snow_disabled_season without disabling autumn", () => {
    localStorage.setItem(LEGACY_SNOW_DISABLED_SEASON_KEY, "2026-2027");

    // Autumn 2026 stays enabled
    useSeasonalStore.getState().syncSeason(new Date(2026, 9, 18, 12, 0, 0));
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    // Winter 2026-2027 starts disabled due to legacy key
    const dec2026 = new Date(2026, 11, 28, 12, 0, 0);
    useSeasonalStore.getState().syncSeason(dec2026);
    expect(useSeasonalStore.getState().activeSeason).toBe("winter");
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    // Re-enabling winter clears legacy key too
    useSeasonalStore.getState().setEnabled(true, dec2026);
    expect(useSeasonalStore.getState().isEnabled).toBe(true);
    expect(localStorage.getItem(LEGACY_SNOW_DISABLED_SEASON_KEY)).toBeNull();
  });

  it("removes storage entry when the last disabled effect is re-enabled", () => {
    const oct2026 = new Date(2026, 9, 18, 12, 0, 0);
    useSeasonalStore.getState().syncSeason(oct2026);
    useSeasonalStore.getState().setEnabled(false, oct2026);
    expect(JSON.parse(localStorage.getItem(SEASONAL_DISABLED_KEY) || "{}")).toEqual({
      autumn: "autumn-2026",
    });

    useSeasonalStore.getState().setEnabled(true, oct2026);
    expect(localStorage.getItem(SEASONAL_DISABLED_KEY)).toBeNull();
  });

  it("handles invalid JSON and localStorage errors safely", () => {
    localStorage.setItem(SEASONAL_DISABLED_KEY, "{not-json");
    const oct2026 = new Date(2026, 9, 18, 12, 0, 0);
    expect(() => useSeasonalStore.getState().syncSeason(oct2026)).not.toThrow();
    expect(useSeasonalStore.getState().isEnabled).toBe(true);

    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(() => useSeasonalStore.getState().setEnabled(false, oct2026)).not.toThrow();
    expect(useSeasonalStore.getState().disabledByEffect.autumn).toBe("autumn-2026");
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    expect(() => useSeasonalStore.getState().syncSeason(oct2026)).not.toThrow();
    expect(useSeasonalStore.getState().disabledByEffect.autumn).toBe("autumn-2026");
    expect(useSeasonalStore.getState().isEnabled).toBe(false);

    setSpy.mockRestore();
    getSpy.mockRestore();
  });
});
