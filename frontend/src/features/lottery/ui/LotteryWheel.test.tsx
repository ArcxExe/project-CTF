import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LotteryWheel, type WheelSector } from "./LotteryWheel";

const sectors: WheelSector[] = [
  { id: "s1", label: "Prize 1", weight: 25, color: "#10b981" },
  { id: "s2", label: "Prize 2", weight: 25, color: "#3b82f6" },
  { id: "s3", label: "Prize 3", weight: 25, color: "#f59e0b" },
  { id: "s4", label: "Prize 4", weight: 25, color: "#ef4444" },
];

function parseRotationDeg(transform: string): number {
  const match = /rotate\((-?\d+(?:\.\d+)?)deg\)/.exec(transform);
  if (!match) {
    throw new Error(`Expected rotate(<deg>deg), got "${transform}"`);
  }
  return Number(match[1]);
}

describe("LotteryWheel", () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let originalMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    rafQueue = new Map();
    nextRafId = 1;
    originalMatchMedia = window.matchMedia;

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      rafQueue.delete(id);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: originalMatchMedia,
    });
  });

  const flushFrame = (timestamp: number) => {
    const entries = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb(timestamp);
    }
  };

  it("spins for 7.2-8.0s via rAF, fires onPegPass, lands inside target sector, and resets pointer", () => {
    const onSpinEnd = vi.fn();
    const onPegPass = vi.fn();

    render(
      <LotteryWheel
        sectors={sectors}
        spinning
        targetIndex={2}
        spinKey={1}
        onSpinEnd={onSpinEnd}
        onPegPass={onPegPass}
      />,
    );

    const rotor = screen.getByTestId("lottery-wheel-rotor");
    const pointer = screen.getByTestId("lottery-wheel-pointer");

    // Step through 0..4000ms: should NOT finish at 4000ms
    act(() => {
      for (let t = 0; t <= 4000; t += 16) {
        flushFrame(t);
      }
    });
    expect(onSpinEnd).not.toHaveBeenCalled();
    expect(onPegPass).toHaveBeenCalled();

    // Step through 4016..8500ms: should complete once between 7200ms and 8000ms
    act(() => {
      for (let t = 4016; t <= 8500 && rafQueue.size > 0; t += 16) {
        flushFrame(t);
      }
    });

    expect(onSpinEnd).toHaveBeenCalledTimes(1);
    expect(pointer.style.transform).toBe("rotate(0deg)");

    // Target index 2 with 4 equal sectors spans [180, 270] degrees
    const finalDeg = parseRotationDeg(rotor.style.transform);
    const wheelAngleAtTop = ((360 - (finalDeg % 360)) + 360) % 360;
    expect(wheelAngleAtTop).toBeGreaterThan(180);
    expect(wheelAngleAtTop).toBeLessThan(270);
  });

  it("does not restart or reset animation when sectors reference changes mid-spin", () => {
    const onSpinEnd = vi.fn();

    const { rerender } = render(
      <LotteryWheel
        sectors={sectors}
        spinning
        targetIndex={1}
        spinKey={1}
        onSpinEnd={onSpinEnd}
      />,
    );

    const rotor = screen.getByTestId("lottery-wheel-rotor");

    act(() => {
      flushFrame(0);
      flushFrame(1000);
    });
    const angleBeforeRerender = parseRotationDeg(rotor.style.transform);
    expect(angleBeforeRerender).toBeGreaterThan(360);

    // Re-render with a fresh sectors array reference (e.g. parent toggled sound mute)
    rerender(
      <LotteryWheel
        sectors={sectors.map((s) => ({ ...s }))}
        spinning
        targetIndex={1}
        spinKey={1}
        onSpinEnd={onSpinEnd}
      />,
    );

    expect(parseRotationDeg(rotor.style.transform)).toBe(angleBeforeRerender);
    expect(rafQueue.size).toBe(1);
  });

  it("completes in 150ms without rAF when prefers-reduced-motion is enabled", () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    const onSpinEnd = vi.fn();
    render(
      <LotteryWheel
        sectors={sectors}
        spinning
        targetIndex={0}
        spinKey={1}
        onSpinEnd={onSpinEnd}
      />,
    );

    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    expect(onSpinEnd).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(onSpinEnd).toHaveBeenCalledTimes(1);
  });

  it("cancels rAF and does not call onSpinEnd if unmounted mid-spin", () => {
    const onSpinEnd = vi.fn();
    const { unmount } = render(
      <LotteryWheel
        sectors={sectors}
        spinning
        targetIndex={0}
        spinKey={1}
        onSpinEnd={onSpinEnd}
      />,
    );

    act(() => {
      flushFrame(0);
      flushFrame(500);
    });

    unmount();

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(rafQueue.size).toBe(0);
    expect(onSpinEnd).not.toHaveBeenCalled();
  });
});
