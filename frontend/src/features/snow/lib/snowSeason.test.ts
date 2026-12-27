import { describe, expect, it } from "vitest";
import { getSnowSeasonKey, isSnowSeason } from "./snowSeason";

describe("snowSeason", () => {
  it("returns false and null on November 30 at 23:59:59", () => {
    const date = new Date(2026, 10, 30, 23, 59, 59);
    expect(isSnowSeason(date)).toBe(false);
    expect(getSnowSeasonKey(date)).toBeNull();
  });

  it("activates on December 1 at 00:00:00 with season key 2026-2027", () => {
    const date = new Date(2026, 11, 1, 0, 0, 0);
    expect(isSnowSeason(date)).toBe(true);
    expect(getSnowSeasonKey(date)).toBe("2026-2027");
  });

  it("stays active on December 31 at 23:59:59 with season key 2026-2027", () => {
    const date = new Date(2026, 11, 31, 23, 59, 59);
    expect(isSnowSeason(date)).toBe(true);
    expect(getSnowSeasonKey(date)).toBe("2026-2027");
  });

  it("stays active on January 1 at 00:00:00 with the same season key 2026-2027", () => {
    const date = new Date(2027, 0, 1, 0, 0, 0);
    expect(isSnowSeason(date)).toBe(true);
    expect(getSnowSeasonKey(date)).toBe("2026-2027");
  });

  it("stays active on January 31 at 23:59:59 with season key 2026-2027", () => {
    const date = new Date(2027, 0, 31, 23, 59, 59);
    expect(isSnowSeason(date)).toBe(true);
    expect(getSnowSeasonKey(date)).toBe("2026-2027");
  });

  it("deactivates on February 1 at 00:00:00", () => {
    const date = new Date(2027, 1, 1, 0, 0, 0);
    expect(isSnowSeason(date)).toBe(false);
    expect(getSnowSeasonKey(date)).toBeNull();
  });

  it("is inactive in mid-summer", () => {
    const date = new Date(2026, 6, 15, 12, 0, 0);
    expect(isSnowSeason(date)).toBe(false);
    expect(getSnowSeasonKey(date)).toBeNull();
  });

  it("starts a new season key on December 1 of the next year", () => {
    const date = new Date(2027, 11, 1, 0, 0, 0);
    expect(isSnowSeason(date)).toBe(true);
    expect(getSnowSeasonKey(date)).toBe("2027-2028");
  });
});
