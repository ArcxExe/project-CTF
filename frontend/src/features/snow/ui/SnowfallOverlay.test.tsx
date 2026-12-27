import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSnowStore } from "@/features/snow/model/snowStore";
import { SnowfallOverlay } from "./SnowfallOverlay";

const createMockContext = () => ({
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
  fillStyle: "",
});

const mockMatchMedia = (matches: boolean) => {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mediaQuery = {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addEventListener: vi.fn((_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_event: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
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

describe("SnowfallOverlay", () => {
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

  it("renders a non-interactive overlay canvas in winter season when enabled", () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    render(<SnowfallOverlay />);

    const canvas = screen.getByTestId("snowfall-canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("fixed", "inset-0", "z-[35]", "pointer-events-none");
  });

  it("unmounts canvas when snow is disabled via store", () => {
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    render(<SnowfallOverlay />);
    expect(screen.getByTestId("snowfall-canvas")).toBeInTheDocument();

    act(() => {
      useSnowStore.getState().setEnabled(false);
    });
    expect(screen.queryByTestId("snowfall-canvas")).not.toBeInTheDocument();
  });

  it("does not render outside winter season", () => {
    vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    render(<SnowfallOverlay />);
    expect(screen.queryByTestId("snowfall-canvas")).not.toBeInTheDocument();
  });

  it("does not render when prefers-reduced-motion is reduce", () => {
    mockMatchMedia(true);
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    useSnowStore.getState().syncSeason();

    render(<SnowfallOverlay />);
    expect(screen.queryByTestId("snowfall-canvas")).not.toBeInTheDocument();
  });

  it("automatically shows and hides on focus when crossing season boundaries", () => {
    vi.setSystemTime(new Date(2026, 10, 30, 23, 59, 0));
    useSnowStore.getState().syncSeason();

    render(<SnowfallOverlay />);
    expect(screen.queryByTestId("snowfall-canvas")).not.toBeInTheDocument();

    vi.setSystemTime(new Date(2026, 11, 1, 0, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(screen.getByTestId("snowfall-canvas")).toBeInTheDocument();

    vi.setSystemTime(new Date(2027, 1, 1, 0, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(screen.queryByTestId("snowfall-canvas")).not.toBeInTheDocument();
  });
});
