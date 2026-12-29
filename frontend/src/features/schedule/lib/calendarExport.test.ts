import { describe, expect, it } from "vitest";
import { buildGoogleCalendarUrl, formatRemainingDuration } from "./calendarExport";

describe("calendarExport", () => {
  it("builds a Google Calendar template URL with escaped fields", () => {
    const url = buildGoogleCalendarUrl({
      sessionType: "PRACTICE",
      cycleNumber: 3,
      title: "SQLi & WAF",
      startsAt: "2026-12-30T10:00:00.000Z",
      endsAt: "2026-12-30T11:30:00.000Z",
      location: "Ауд. 402",
      description: "Взять ноутбук",
    });

    expect(url).toContain("https://calendar.google.com/calendar/render?");
    expect(url).toContain("action=TEMPLATE");
    expect(url).toContain("dates=20261230T100000Z%2F20261230T113000Z");
    const parsed = new URL(url);
    expect(parsed.searchParams.get("text")).toBe("Практика №3: SQLi & WAF");
    expect(parsed.searchParams.get("location")).toBe("Ауд. 402");
    expect(parsed.searchParams.get("details")).toBe("Взять ноутбук");
  });

  it("formats remaining duration accurately", () => {
    const base = new Date("2026-12-30T10:00:00Z").getTime();
    expect(formatRemainingDuration("2026-12-30T11:25:00Z", base)).toBe("Осталось 1 ч 25 мин");
    expect(formatRemainingDuration("2026-12-30T10:40:00Z", base)).toBe("Осталось 40 мин");
    expect(formatRemainingDuration("2026-12-30T11:00:00Z", base)).toBe("Осталось 1 ч");
  });
});
