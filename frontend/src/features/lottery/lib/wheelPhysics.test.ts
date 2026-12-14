import { describe, expect, it } from "vitest";
import {
  computeSpinTargetRotation,
  countPegCrossings,
  evaluateSpinProgress,
  MAX_EXTRA_TURNS,
  MAX_SPIN_DURATION_MS,
  MIN_EXTRA_TURNS,
  MIN_SPIN_DURATION_MS,
  pickLandingAngle,
  stepPointerSpring,
} from "./wheelPhysics";

describe("wheelPhysics", () => {
  describe("evaluateSpinProgress", () => {
    it("returns exact boundary values at t<=0 and t>=1", () => {
      expect(evaluateSpinProgress(-0.5)).toEqual({ progress: 0, speedRatio: 0 });
      expect(evaluateSpinProgress(0)).toEqual({ progress: 0, speedRatio: 0 });
      expect(evaluateSpinProgress(1)).toEqual({ progress: 1, speedRatio: 0 });
      expect(evaluateSpinProgress(1.5)).toEqual({ progress: 1, speedRatio: 0 });
    });

    it("is strictly monotonic across [0, 1] with peak speed near t=0.04 and slow tail", () => {
      let prevProgress = -1;
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const { progress, speedRatio } = evaluateSpinProgress(t);
        expect(progress).toBeGreaterThan(prevProgress);
        expect(speedRatio).toBeGreaterThanOrEqual(0);
        expect(speedRatio).toBeLessThanOrEqual(1);
        prevProgress = progress;
      }

      const peak = evaluateSpinProgress(0.04);
      expect(peak.speedRatio).toBeCloseTo(1, 5);

      const tail = evaluateSpinProgress(0.8);
      const remaining = 1 - tail.progress;
      expect(remaining).toBeGreaterThan(0.004);
      expect(remaining).toBeLessThan(0.02);
    });
  });

  describe("pickLandingAngle", () => {
    it("returns angle strictly inside wide/normal sectors with >=3.5deg margin", () => {
      for (const [start, end] of [
        [0, 90],
        [90, 180],
        [45, 75],
      ]) {
        for (const r of [0, 0.5, 1]) {
          const angle = pickLandingAngle(start, end, () => r);
          expect(angle).toBeGreaterThanOrEqual(start + 3.5);
          expect(angle).toBeLessThanOrEqual(end - 3.5);
        }
      }
    });

    it("stays safely inside narrow sectors without crossing edges", () => {
      for (const [start, end] of [
        [0, 8],
        [0, 16],
      ]) {
        for (const r of [0, 0.5, 1]) {
          const angle = pickLandingAngle(start, end, () => r);
          expect(angle).toBeGreaterThan(start);
          expect(angle).toBeLessThan(end);
        }
      }
    });
  });

  describe("computeSpinTargetRotation", () => {
    it("aligns targetRotation + landingAngle to 0 mod 360 with 8-9 extra turns and 7200-8000ms duration", () => {
      for (const currentRotation of [0, 137.5, 2900]) {
        for (const landingAngle of [12.3, 180, 349.7]) {
          for (const r of [0, 0.5, 0.9999]) {
            const { targetRotation, durationMs } = computeSpinTargetRotation(
              currentRotation,
              landingAngle,
              () => r,
            );
            const mod = (((targetRotation + landingAngle) % 360) + 360) % 360;
            const distToZero = Math.min(mod, 360 - mod);
            expect(distToZero).toBeLessThan(1e-9);

            const delta = targetRotation - currentRotation;
            expect(delta).toBeGreaterThanOrEqual(MIN_EXTRA_TURNS * 360);
            expect(delta).toBeLessThan((MAX_EXTRA_TURNS + 1) * 360);

            expect(durationMs).toBeGreaterThanOrEqual(MIN_SPIN_DURATION_MS);
            expect(durationMs).toBeLessThanOrEqual(MAX_SPIN_DURATION_MS);
          }
        }
      }
    });
  });

  describe("countPegCrossings", () => {
    it("returns 0 when <= 1 peg or rotation does not advance", () => {
      expect(countPegCrossings(0, 360, [])).toBe(0);
      expect(countPegCrossings(0, 360, [0])).toBe(0);
      expect(countPegCrossings(100, 100, [0, 180])).toBe(0);
      expect(countPegCrossings(100, 90, [0, 180])).toBe(0);
    });

    it("does not double-fire when starting exactly on a peg", () => {
      expect(countPegCrossings(0, 0.5, [0, 180])).toBe(0);
    });

    it("counts exact number of pegs over a full 360deg turn", () => {
      const pegs = [0, 30, 150, 270];
      expect(countPegCrossings(10, 370, pegs)).toBe(pegs.length);
    });

    it("catches crossing right at nextRotation = 90 for pegAngle = 270", () => {
      expect(countPegCrossings(89.5, 90, [0, 270])).toBe(1);
    });
  });

  describe("stepPointerSpring", () => {
    it("kicks pointer negative on peg crossing and stronger at higher speed", () => {
      const slow = stepPointerSpring({ angle: 0, velocity: 0 }, 1 / 60, true, 0.1);
      const fast = stepPointerSpring({ angle: 0, velocity: 0 }, 1 / 60, true, 1.0);
      expect(slow.angle).toBeLessThanOrEqual(-10);
      expect(fast.angle).toBeLessThan(slow.angle);
    });

    it("settles back to zero over ~0.8s without further crossings and stays bounded on huge dtSec", () => {
      let state = stepPointerSpring({ angle: 0, velocity: 0 }, 1 / 60, true, 1.0);
      for (let i = 0; i < 60; i++) {
        state = stepPointerSpring(state, 1 / 60, false, 0);
      }
      expect(state).toEqual({ angle: 0, velocity: 0 });

      const resumed = stepPointerSpring({ angle: -15, velocity: -200 }, 5, false, 0.5);
      expect(resumed.angle).toBeGreaterThanOrEqual(-32);
      expect(resumed.angle).toBeLessThanOrEqual(8);
    });
  });
});
