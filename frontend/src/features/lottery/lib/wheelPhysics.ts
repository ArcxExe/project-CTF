export const MIN_SPIN_DURATION_MS = 7200;
export const MAX_SPIN_DURATION_MS = 8000;
export const MIN_EXTRA_TURNS = 8;
export const MAX_EXTRA_TURNS = 9;

export interface SpinProgress {
  progress: number;
  speedRatio: number;
}

export interface PointerSpringState {
  angle: number;
  velocity: number;
}

/**
 * Evaluates normalized spin distance and instantaneous angular speed ratio at normalized time t in [0, 1].
 * Uses a short C^1 launch ramp followed by a smooth cubic deceleration tail.
 */
export function evaluateSpinProgress(t: number): SpinProgress {
  if (t <= 0) {
    return { progress: 0, speedRatio: 0 };
  }
  if (t >= 1) {
    return { progress: 1, speedRatio: 0 };
  }

  const r = 0.04;
  const p = 2.0;
  const i1 = (2 * r) / Math.PI;
  const i2 = (1 - r) / (p + 1);
  const totalArea = i1 + i2;

  if (t <= r) {
    const phase = (t / r) * (Math.PI / 2);
    const speedRatio = Math.sin(phase);
    const area = i1 * (1 - Math.cos(phase));
    return { progress: area / totalArea, speedRatio };
  }

  const u = (1 - t) / (1 - r);
  const speedRatio = Math.pow(u, p);
  const area = i1 + i2 * (1 - Math.pow(u, p + 1));
  return { progress: area / totalArea, speedRatio };
}

/**
 * Picks a randomized landing angle inside [startAngle, endAngle] with safe clearance from divider pegs.
 */
export function pickLandingAngle(
  startAngle: number,
  endAngle: number,
  random: () => number = Math.random,
): number {
  const span = endAngle - startAngle;
  if (span <= 0) {
    return startAngle;
  }
  const margin = Math.min(span * 0.4, Math.max(3.5, Math.min(span * 0.18, 8)));
  const r = Math.min(1, Math.max(0, random()));
  return startAngle + margin + r * (span - 2 * margin);
}

/**
 * Computes target cumulative rotation and spin duration (7.2–8.0s, 8–9 extra turns)
 * so that landingAngle aligns with the top 12-o'clock pointer.
 */
export function computeSpinTargetRotation(
  currentRotation: number,
  landingAngle: number,
  random: () => number = Math.random,
): { targetRotation: number; durationMs: number } {
  const desiredMod = (360 - (landingAngle % 360) + 360) % 360;
  const currentMod = ((currentRotation % 360) + 360) % 360;
  const deltaMod = (desiredMod - currentMod + 360) % 360;

  const turnsSpan = MAX_EXTRA_TURNS - MIN_EXTRA_TURNS + 1;
  const extraTurns =
    MIN_EXTRA_TURNS + Math.min(turnsSpan - 1, Math.floor(Math.max(0, random()) * turnsSpan));
  const targetRotation = currentRotation + extraTurns * 360 + deltaMod;
  const durationMs = Math.round(
    MIN_SPIN_DURATION_MS +
      Math.min(1, Math.max(0, random())) * (MAX_SPIN_DURATION_MS - MIN_SPIN_DURATION_MS),
  );

  return { targetRotation, durationMs };
}

/**
 * Counts how many divider pegs crossed the top 12-o'clock pointer during clockwise rotation
 * from prevRotation to nextRotation.
 */
export function countPegCrossings(
  prevRotation: number,
  nextRotation: number,
  pegAngles: number[],
): number {
  if (nextRotation <= prevRotation || pegAngles.length <= 1) {
    return 0;
  }

  let crossings = 0;
  for (const pegAngle of pegAngles) {
    const p0 = ((360 - (pegAngle % 360)) % 360 + 360) % 360;
    crossings += Math.floor((nextRotation - p0) / 360) - Math.floor((prevRotation - p0) / 360);
  }
  return crossings;
}

/**
 * Advances the spring-damped top pointer physics for one frame.
 */
export function stepPointerSpring(
  state: PointerSpringState,
  dtSec: number,
  pegCrossed: boolean,
  speedRatio: number,
): PointerSpringState {
  const clampedDt = Math.min(Math.max(dtSec, 0), 0.05);
  const clampedSpeed = Math.min(Math.max(speedRatio, 0), 1);

  let angle = state.angle;
  let velocity = state.velocity;

  if (pegCrossed) {
    const kickAngle = -(10 + 16 * clampedSpeed);
    angle = Math.min(angle, kickAngle);
    velocity = Math.min(velocity, -(140 + 260 * clampedSpeed));
  }

  const maxStep = 1 / 120;
  const stiffness = 380;
  const damping = 22;

  let remaining = clampedDt;
  while (remaining > 0) {
    const subDt = Math.min(remaining, maxStep);
    const acc = -stiffness * angle - damping * velocity;
    velocity += acc * subDt;
    angle += velocity * subDt;
    if (angle < -32) {
      angle = -32;
      if (velocity < 0) velocity = 0;
    } else if (angle > 8) {
      angle = 8;
      if (velocity > 0) velocity = 0;
    }
    remaining -= subDt;
  }

  if (!pegCrossed && Math.abs(angle) < 0.05 && Math.abs(velocity) < 0.5) {
    return { angle: 0, velocity: 0 };
  }

  return { angle, velocity };
}
