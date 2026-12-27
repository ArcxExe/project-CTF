import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEASONAL_DISABLED_KEY,
  useSeasonalStore,
} from "@/features/seasonal/model/seasonalStore";
import { SeasonalToggle } from "./SeasonalToggle";

describe("SeasonalToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders snow toggle in winter and persists dismissal", async () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    const user = userEvent.setup();
    render(<SeasonalToggle />);

    const button = screen.getByRole("button", { name: "Выключить снег" });
    expect(button).toHaveAttribute("aria-pressed", "true");

    await user.click(button);
    expect(screen.getByRole("button", { name: "Включить снег" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(JSON.parse(localStorage.getItem(SEASONAL_DISABLED_KEY) || "{}")).toEqual({
      winter: "winter-2026-2027",
    });

    await user.click(screen.getByRole("button", { name: "Включить снег" }));
    expect(screen.getByRole("button", { name: "Выключить снег" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(localStorage.getItem(SEASONAL_DISABLED_KEY)).toBeNull();
  });

  it("renders spring sakura petal toggle in March-April and persists dismissal", async () => {
    vi.setSystemTime(new Date(2026, 2, 20, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    const user = userEvent.setup();
    render(<SeasonalToggle />);

    const button = screen.getByRole("button", { name: "Выключить лепестки" });
    expect(button).toHaveAttribute("aria-pressed", "true");

    await user.click(button);
    expect(screen.getByRole("button", { name: "Включить лепестки" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(JSON.parse(localStorage.getItem(SEASONAL_DISABLED_KEY) || "{}")).toEqual({
      spring: "spring-2026",
    });
  });

  it("renders autumn leaf toggle in October-November and persists dismissal independently", async () => {
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    const user = userEvent.setup();
    render(<SeasonalToggle />);

    const button = screen.getByRole("button", { name: "Выключить листья" });
    expect(button).toHaveAttribute("aria-pressed", "true");

    await user.click(button);
    expect(screen.getByRole("button", { name: "Включить листья" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(JSON.parse(localStorage.getItem(SEASONAL_DISABLED_KEY) || "{}")).toEqual({
      autumn: "autumn-2026",
    });
  });

  it("renders nothing outside seasonal windows", () => {
    vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    const { container } = render(<SeasonalToggle />);
    expect(container).toBeEmptyDOMElement();
  });

  it("supports full, compact, and icon variants", () => {
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    const { rerender } = render(<SeasonalToggle variant="full" />);
    expect(screen.getByRole("button", { name: "Выключить листья" })).toHaveClass("h-9", "w-9");

    rerender(<SeasonalToggle variant="compact" />);
    expect(screen.getByRole("button", { name: "Выключить листья" })).toHaveClass("h-7", "w-7");

    rerender(<SeasonalToggle variant="icon" />);
    expect(screen.getByRole("button", { name: "Выключить листья" })).toHaveClass("h-10", "w-10");
  });
});
