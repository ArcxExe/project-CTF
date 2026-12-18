import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompetitionCountdown, getCountdownParts } from "./CompetitionCountdown";

describe("getCountdownParts", () => {
  it("computes days, hours, minutes, and seconds for future timestamps", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();
    const target = new Date("2026-12-20T15:04:09Z");

    expect(getCountdownParts(target, nowMs)).toEqual({
      remainingMs: ((2 * 86400 + 3 * 3600 + 4 * 60 + 9) * 1000),
      isExpired: false,
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 9,
    });
  });

  it("computes sub-day durations with zero days", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();
    const target = new Date("2026-12-18T13:05:30Z");

    expect(getCountdownParts(target, nowMs)).toEqual({
      remainingMs: (3600 + 5 * 60 + 30) * 1000,
      isExpired: false,
      days: 0,
      hours: 1,
      minutes: 5,
      seconds: 30,
    });
  });

  it("returns isExpired=true and zeroed parts when target is now or in the past", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();

    expect(getCountdownParts(new Date("2026-12-18T12:00:00Z"), nowMs)).toEqual({
      remainingMs: 0,
      isExpired: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });

    expect(getCountdownParts(new Date("2026-12-18T11:59:00Z"), nowMs)).toEqual({
      remainingMs: 0,
      isExpired: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });
  });
});

describe("CompetitionCountdown", () => {
  it("renders card variant for until-start with days when >= 1 day remains", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();
    const target = new Date("2026-12-20T15:04:09Z");

    render(
      <CompetitionCountdown
        targetDate={target}
        mode="until-start"
        nowMs={nowMs}
        variant="card"
      />,
    );

    expect(screen.getByText("До начала соревнования")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Дн")).toBeInTheDocument();
    expect(screen.getByText("03")).toBeInTheDocument();
    expect(screen.getByText("04")).toBeInTheDocument();
    expect(screen.getByText("09")).toBeInTheDocument();
  });

  it("omits days tile in card variant when < 1 day remains", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();
    const target = new Date("2026-12-18T14:05:07Z");

    render(
      <CompetitionCountdown
        targetDate={target}
        mode="until-start"
        nowMs={nowMs}
        variant="card"
      />,
    );

    expect(screen.queryByText("Дн")).not.toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();
    expect(screen.getByText("05")).toBeInTheDocument();
    expect(screen.getByText("07")).toBeInTheDocument();
  });

  it("renders expired state in card variant for until-start", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();

    render(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T12:00:00Z")}
        mode="until-start"
        nowMs={nowMs}
        variant="card"
      />,
    );

    expect(screen.getByText("Соревнование начинается...")).toBeInTheDocument();
  });

  it("renders compact variant for until-end with normal, warning, danger, and expired tones", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();

    const { rerender } = render(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T14:30:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="compact"
      />,
    );
    const normalTimer = screen.getByRole("timer");
    expect(normalTimer).toHaveTextContent("До завершения: 02:30:00");
    expect(normalTimer.className).toContain("text-primary");

    rerender(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T12:45:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="compact"
      />,
    );
    const warningTimer = screen.getByRole("timer");
    expect(warningTimer).toHaveTextContent("До завершения: 00:45:00");
    expect(warningTimer.className).toContain("text-warning");

    rerender(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T12:10:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="compact"
      />,
    );
    const dangerTimer = screen.getByRole("timer");
    expect(dangerTimer).toHaveTextContent("До завершения: 00:10:00");
    expect(dangerTimer.className).toContain("text-danger");

    rerender(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T11:59:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="compact"
      />,
    );
    const expiredTimer = screen.getByRole("timer");
    expect(expiredTimer).toHaveTextContent("Время истекло");
    expect(expiredTimer.className).toContain("text-danger");
  });

  it("renders card variant for until-end with normal, warning, and danger tones", () => {
    const nowMs = new Date("2026-12-18T12:00:00Z").getTime();

    const { rerender } = render(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T15:00:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="card"
      />,
    );
    expect(screen.getByText("До завершения соревнования").parentElement?.className).toContain(
      "text-primary",
    );

    rerender(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T12:45:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="card"
      />,
    );
    expect(screen.getByText("До завершения соревнования").parentElement?.className).toContain(
      "text-warning",
    );

    rerender(
      <CompetitionCountdown
        targetDate={new Date("2026-12-18T12:10:00Z")}
        mode="until-end"
        nowMs={nowMs}
        variant="card"
      />,
    );
    expect(screen.getByText("До завершения соревнования").parentElement?.className).toContain(
      "text-danger",
    );
  });
});
