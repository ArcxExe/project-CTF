import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SNOW_DISABLED_SEASON_KEY, useSnowStore } from "@/features/snow/model/snowStore";
import { SnowToggle } from "./SnowToggle";

describe("SnowToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders toggle button in winter season and toggles snow state and localStorage", async () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    const user = userEvent.setup();
    render(<SnowToggle />);

    const button = screen.getByRole("button", { name: "Выключить снег" });
    expect(button).toHaveAttribute("aria-pressed", "true");

    await user.click(button);
    expect(screen.getByRole("button", { name: "Включить снег" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(localStorage.getItem(SNOW_DISABLED_SEASON_KEY)).toBe("2026-2027");

    await user.click(screen.getByRole("button", { name: "Включить снег" }));
    expect(screen.getByRole("button", { name: "Выключить снег" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(localStorage.getItem(SNOW_DISABLED_SEASON_KEY)).toBeNull();
  });

  it("renders nothing outside the winter season", () => {
    vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    const { container } = render(<SnowToggle />);
    expect(container).toBeEmptyDOMElement();
  });

  it("supports full, compact, and icon variants", () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    const { rerender } = render(<SnowToggle variant="full" />);
    expect(screen.getByRole("button", { name: "Выключить снег" })).toHaveClass("h-9", "w-9");

    rerender(<SnowToggle variant="compact" />);
    expect(screen.getByRole("button", { name: "Выключить снег" })).toHaveClass("h-7", "w-7");

    rerender(<SnowToggle variant="icon" />);
    expect(screen.getByRole("button", { name: "Выключить снег" })).toHaveClass("h-10", "w-10");
  });
});
