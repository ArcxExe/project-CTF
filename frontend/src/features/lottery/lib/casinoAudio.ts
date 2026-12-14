import type { LotterySpin } from "@/shared/types/lottery";

export type SpinOutcome = "jackpot" | "win" | "lose";

const SOUND_MUTED_KEY = "lottery_sound_muted";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function classifySpinOutcome(
  spin: Pick<LotterySpin, "rewardType" | "rewardValue">,
): SpinOutcome {
  if (spin.rewardType === "EXAM_GRADE") {
    if (spin.rewardValue >= 5) return "jackpot";
    if (spin.rewardValue >= 4) return "win";
    return "lose";
  }
  if (
    spin.rewardType === "SUB_CTF" ||
    spin.rewardType === "SUB_LAB" ||
    spin.rewardType === "SUB_KT"
  ) {
    return "lose";
  }
  return "win";
}

export function getSoundMuted(): boolean {
  try {
    return window.localStorage.getItem(SOUND_MUTED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(SOUND_MUTED_KEY, muted ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}

export function playWheelTick(speedRatio = 1): void {
  if (getSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const intensity = Math.min(1, Math.max(0.25, speedRatio));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(720 + 260 * intensity, now);
    osc.frequency.exponentialRampToValueAtTime(280 + 110 * intensity, now + 0.022);

    gain.gain.setValueAtTime(0.065 + 0.05 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  } catch {
    // ignore audio errors
  }
}

export function startWheelTickSequence(durationMs: number): () => void {
  if (getSoundMuted() || durationMs <= 0) {
    return () => {};
  }
  const timers: number[] = [];
  const totalTicks = durationMs <= 400 ? 3 : 30;
  for (let i = 0; i < totalTicks; i++) {
    // Ease-in progress mapped onto decelerating wheel: more frequent early, sparse at end
    const p = i / totalTicks;
    const delay = Math.round(durationMs * Math.pow(p, 1.85) * 0.94);
    const id = window.setTimeout(() => {
      playWheelTick();
    }, delay);
    timers.push(id);
  }

  return () => {
    for (const id of timers) {
      window.clearTimeout(id);
    }
  };
}

export function playWinFanfare(isJackpot = false): void {
  if (getSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = isJackpot
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.095;
      const dur = idx === notes.length - 1 ? 0.55 : 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });

    // Subtle sparkle chime chord at the end
    const chordStart = now + notes.length * 0.095;
    [1046.5, 1318.51, 1567.98].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, chordStart);
      gain.gain.setValueAtTime(0.08, chordStart);
      gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(chordStart);
      osc.stop(chordStart + 0.67);
    });
  } catch {
    // ignore audio errors
  }
}

export function playLoseSound(): void {
  if (getSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 311.13, offset: 0, dur: 0.24 },
      { freq: 293.66, offset: 0.24, dur: 0.24 },
      { freq: 277.18, offset: 0.48, dur: 0.24 },
      { freq: 220.0, offset: 0.72, dur: 0.62 },
    ];

    notes.forEach(({ freq, offset, dur }, idx) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, start);
      if (idx === notes.length - 1) {
        osc.frequency.exponentialRampToValueAtTime(164.81, start + dur);
      }

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  } catch {
    // ignore audio errors
  }
}
