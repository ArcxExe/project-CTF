import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSeasonalStore } from "@/features/seasonal/model/seasonalStore";
import { SeasonalBrandIcon } from "./SeasonalBrandIcon";

describe("SeasonalBrandIcon", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows Santa hat in December and January even if falling snow is disabled", () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();
    useSeasonalStore.getState().setEnabled(false);

    render(<SeasonalBrandIcon />);
    expect(screen.getByTestId("winter-santa-hat")).toBeInTheDocument();
  });

  it("hides Santa hat in spring, autumn, and off-season", () => {
    const dates = [
      new Date(2026, 2, 20, 12, 0, 0),
      new Date(2026, 6, 15, 12, 0, 0),
      new Date(2026, 9, 18, 12, 0, 0),
    ];

    const { rerender } = render(<SeasonalBrandIcon />);
    for (const date of dates) {
      vi.setSystemTime(date);
      useSeasonalStore.getState().syncSeason();
      rerender(<SeasonalBrandIcon />);
      expect(screen.queryByTestId("winter-santa-hat")).not.toBeInTheDocument();
    }
  });
});
