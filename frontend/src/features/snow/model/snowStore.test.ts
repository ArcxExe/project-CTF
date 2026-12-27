import { beforeEach, describe, expect, it, vi } from "vitest";
import { SNOW_DISABLED_SEASON_KEY, useSnowStore } from "./snowStore";

describe("useSnowStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useSnowStore.setState({
      seasonKey: null,
      isSeasonActive: false,
      disabledSeason: null,
      isEnabled: false,
    });
  });

  it("enables snow by default in December and January", () => {
    useSnowStore.getState().syncSeason(new Date(2026, 11, 28, 12, 0, 0));
    expect(useSnowStore.getState().isSeasonActive).toBe(true);
    expect(useSnowStore.getState().seasonKey).toBe("2026-2027");
    expect(useSnowStore.getState().isEnabled).toBe(true);

    useSnowStore.getState().syncSeason(new Date(2027, 0, 15, 12, 0, 0));
    expect(useSnowStore.getState().isSeasonActive).toBe(true);
    expect(useSnowStore.getState().seasonKey).toBe("2026-2027");
    expect(useSnowStore.getState().isEnabled).toBe(true);
  });

  it("stays disabled outside the season even if setEnabled(true) is called", () => {
    const outOfSeasonDates = [
      new Date(2026, 1, 1, 0, 0, 0),
      new Date(2026, 6, 15, 12, 0, 0),
      new Date(2026, 10, 30, 23, 59, 59),
    ];

    for (const date of outOfSeasonDates) {
      useSnowStore.getState().syncSeason(date);
      expect(useSnowStore.getState().isSeasonActive).toBe(false);
      expect(useSnowStore.getState().isEnabled).toBe(false);

      useSnowStore.getState().setEnabled(true, date);
      expect(useSnowStore.getState().isEnabled).toBe(false);
    }
  });

  it("persists dismissal for the current season and re-enables automatically next winter", () => {
    const dec2026 = new Date(2026, 11, 28, 12, 0, 0);
    const jan2027 = new Date(2027, 0, 10, 12, 0, 0);
    const dec2027 = new Date(2027, 11, 1, 0, 0, 0);

    useSnowStore.getState().syncSeason(dec2026);
    useSnowStore.getState().toggleSnow(dec2026);

    expect(localStorage.getItem(SNOW_DISABLED_SEASON_KEY)).toBe("2026-2027");
    expect(useSnowStore.getState().isEnabled).toBe(false);

    useSnowStore.getState().syncSeason(jan2027);
    expect(useSnowStore.getState().isSeasonActive).toBe(true);
    expect(useSnowStore.getState().isEnabled).toBe(false);

    useSnowStore.getState().syncSeason(dec2027);
    expect(useSnowStore.getState().isSeasonActive).toBe(true);
    expect(useSnowStore.getState().seasonKey).toBe("2027-2028");
    expect(useSnowStore.getState().isEnabled).toBe(true);
  });

  it("removes storage key when re-enabled", () => {
    const dec2026 = new Date(2026, 11, 28, 12, 0, 0);

    useSnowStore.getState().syncSeason(dec2026);
    useSnowStore.getState().setEnabled(false, dec2026);
    expect(localStorage.getItem(SNOW_DISABLED_SEASON_KEY)).toBe("2026-2027");

    useSnowStore.getState().setEnabled(true, dec2026);
    expect(localStorage.getItem(SNOW_DISABLED_SEASON_KEY)).toBeNull();
    expect(useSnowStore.getState().isEnabled).toBe(true);
  });

  it("does not throw and preserves in-memory disabledSeason when localStorage throws", () => {
    const dec2026 = new Date(2026, 11, 28, 12, 0, 0);
    useSnowStore.getState().syncSeason(dec2026);

    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(() => useSnowStore.getState().setEnabled(false, dec2026)).not.toThrow();
    expect(useSnowStore.getState().disabledSeason).toBe("2026-2027");
    expect(useSnowStore.getState().isEnabled).toBe(false);

    expect(() => useSnowStore.getState().syncSeason(dec2026)).not.toThrow();
    expect(useSnowStore.getState().disabledSeason).toBe("2026-2027");
    expect(useSnowStore.getState().isEnabled).toBe(false);

    setSpy.mockRestore();
    getSpy.mockRestore();
  });
});
