import { describe, expect, it } from "vitest";
import { getActiveSeason, normalizeLegacyWinterKey } from "./season";

describe("season", () => {
  it("returns null on February 28 and May 1, and activates spring on March 1 through April 30", () => {
    expect(getActiveSeason(new Date(2026, 1, 28, 23, 59, 59))).toBeNull();
    expect(getActiveSeason(new Date(2026, 2, 1, 0, 0, 0))).toEqual({
      effect: "spring",
      key: "spring-2026",
    });
    expect(getActiveSeason(new Date(2026, 3, 30, 23, 59, 59))).toEqual({
      effect: "spring",
      key: "spring-2026",
    });
    expect(getActiveSeason(new Date(2026, 4, 1, 0, 0, 0))).toBeNull();
  });

  it("returns null on September 30 at 23:59:59", () => {
    expect(getActiveSeason(new Date(2026, 8, 30, 23, 59, 59))).toBeNull();
  });

  it("activates autumn on October 1 at 00:00:00", () => {
    expect(getActiveSeason(new Date(2026, 9, 1, 0, 0, 0))).toEqual({
      effect: "autumn",
      key: "autumn-2026",
    });
  });

  it("keeps autumn active on November 30 at 23:59:59", () => {
    expect(getActiveSeason(new Date(2026, 10, 30, 23, 59, 59))).toEqual({
      effect: "autumn",
      key: "autumn-2026",
    });
  });

  it("transitions directly to winter on December 1 at 00:00:00", () => {
    expect(getActiveSeason(new Date(2026, 11, 1, 0, 0, 0))).toEqual({
      effect: "winter",
      key: "winter-2026-2027",
    });
  });

  it("keeps winter active through January 31 at 23:59:59 with the same key", () => {
    expect(getActiveSeason(new Date(2027, 0, 1, 0, 0, 0))).toEqual({
      effect: "winter",
      key: "winter-2026-2027",
    });
    expect(getActiveSeason(new Date(2027, 0, 31, 23, 59, 59))).toEqual({
      effect: "winter",
      key: "winter-2026-2027",
    });
  });

  it("deactivates on February 1 at 00:00:00 and stays inactive in summer", () => {
    expect(getActiveSeason(new Date(2027, 1, 1, 0, 0, 0))).toBeNull();
    expect(getActiveSeason(new Date(2026, 6, 15, 12, 0, 0))).toBeNull();
  });

  it("generates new keys for the next year", () => {
    expect(getActiveSeason(new Date(2027, 2, 15, 12, 0, 0))).toEqual({
      effect: "spring",
      key: "spring-2027",
    });
    expect(getActiveSeason(new Date(2027, 9, 15, 12, 0, 0))).toEqual({
      effect: "autumn",
      key: "autumn-2027",
    });
    expect(getActiveSeason(new Date(2027, 11, 1, 0, 0, 0))).toEqual({
      effect: "winter",
      key: "winter-2027-2028",
    });
  });

  it("normalizes legacy winter storage keys", () => {
    expect(normalizeLegacyWinterKey("2026-2027")).toBe("winter-2026-2027");
    expect(normalizeLegacyWinterKey("winter-2026-2027")).toBe("winter-2026-2027");
    expect(normalizeLegacyWinterKey(null)).toBeNull();
    expect(normalizeLegacyWinterKey("")).toBeNull();
  });
});
