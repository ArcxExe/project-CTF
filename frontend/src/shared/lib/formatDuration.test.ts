import { describe, expect, it } from "vitest";
import { formatDateTime, formatDuration } from "./formatDuration";

describe("formatDuration", () => {
  it("returns em dash for null, undefined, NaN, and negative values", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
  });

  it("formats seconds, minutes, hours, and days in Russian", () => {
    expect(formatDuration(0)).toBe("0 сек");
    expect(formatDuration(45)).toBe("45 сек");
    expect(formatDuration(60)).toBe("1 мин");
    expect(formatDuration(125)).toBe("2 мин 5 сек");
    expect(formatDuration(3600)).toBe("1 ч");
    expect(formatDuration(4500)).toBe("1 ч 15 мин");
    expect(formatDuration(86400)).toBe("1 д");
    expect(formatDuration(93600)).toBe("1 д 2 ч");
  });
});

describe("formatDateTime", () => {
  it("returns em dash for missing or invalid dates", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime(undefined)).toBe("—");
    expect(formatDateTime("-")).toBe("—");
    expect(formatDateTime("not-a-date")).toBe("—");
  });

  it("formats valid ISO dates", () => {
    const formatted = formatDateTime("2026-12-08T10:00:00Z");
    expect(formatted).not.toBe("—");
    expect(formatted.length).toBeGreaterThan(5);
  });
});
