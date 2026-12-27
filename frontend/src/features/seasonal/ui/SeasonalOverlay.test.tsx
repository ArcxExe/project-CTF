import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSeasonalStore } from "@/features/seasonal/model/seasonalStore";
import { SeasonalOverlay } from "./SeasonalOverlay";

const createMockContext = () => ({
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  moveTo: vi.fn(),
  bezierCurveTo: vi.fn(),
  fillStyle: "",
});

const mockMatchMedia = (matches: boolean) => {
  const mediaQuery = {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };

  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue(mediaQuery),
  });

  return mediaQuery;
};

describe("SeasonalOverlay", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    mockMatchMedia(false);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => createMockContext() as unknown as CanvasRenderingContext2D,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("renders winter snowfall canvas in December", () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);

    const canvas = screen.getByTestId("seasonal-overlay-canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute("data-season", "winter");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("fixed", "inset-0", "z-[35]", "pointer-events-none");
  });

  it("renders spring sakura canvas in March-April", () => {
    vi.setSystemTime(new Date(2026, 2, 20, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);

    const canvas = screen.getByTestId("seasonal-overlay-canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute("data-season", "spring");
  });

  it("renders autumn leaves canvas in October-November", () => {
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);

    const canvas = screen.getByTestId("seasonal-overlay-canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute("data-season", "autumn");
  });

  it("unmounts canvas when disabled via store", () => {
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);
    expect(screen.getByTestId("seasonal-overlay-canvas")).toBeInTheDocument();

    act(() => {
      useSeasonalStore.getState().setEnabled(false);
    });
    expect(screen.queryByTestId("seasonal-overlay-canvas")).not.toBeInTheDocument();
  });

  it("does not render outside active seasons", () => {
    vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);
    expect(screen.queryByTestId("seasonal-overlay-canvas")).not.toBeInTheDocument();
  });

  it("does not render when prefers-reduced-motion is reduce", () => {
    mockMatchMedia(true);
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);
    expect(screen.queryByTestId("seasonal-overlay-canvas")).not.toBeInTheDocument();
  });

  it("transitions across Sep 30 -> Oct 1 -> Dec 1 -> Feb 1 on focus", () => {
    vi.setSystemTime(new Date(2026, 8, 30, 23, 59, 0));
    useSeasonalStore.getState().syncSeason();

    render(<SeasonalOverlay />);
    expect(screen.queryByTestId("seasonal-overlay-canvas")).not.toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 9, 1, 0, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(screen.getByTestId("seasonal-overlay-canvas")).toHaveAttribute("data-season", "autumn");

    vi.setSystemTime(new Date(2026, 11, 1, 0, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(screen.getByTestId("seasonal-overlay-canvas")).toHaveAttribute("data-season", "winter");

    vi.setSystemTime(new Date(2027, 1, 1, 0, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(screen.queryByTestId("seasonal-overlay-canvas")).not.toBeInTheDocument();
  });
});
