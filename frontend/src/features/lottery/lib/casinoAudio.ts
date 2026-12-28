import type { LotterySpin } from "@/shared/types/lottery";

export type SpinOutcome = "jackpot" | "win" | "lose";

const SOUND_MUTED_KEY = "lottery_sound_muted";

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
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

function playBallClack(ctx: AudioContext, intensity = 0.8, pitchJitter = 1): void {
  const now = ctx.currentTime;
  const vol = Math.min(1, Math.max(0.2, intensity));

  // Crisp ivory-on-brass click body
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime((1650 + 500 * vol) * pitchJitter, now);
  osc.frequency.exponentialRampToValueAtTime((620 + 180 * vol) * pitchJitter, now + 0.018);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.025);

  // Subtle wooden resonance overtone
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = "sine";
  body.frequency.setValueAtTime(340 * pitchJitter, now);
  body.frequency.exponentialRampToValueAtTime(190 * pitchJitter, now + 0.032);
  bodyGain.gain.setValueAtTime(0.045 * vol, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
  body.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  body.start(now);
  body.stop(now + 0.036);
}

/** Synthesizes the roulette ball rolling around the rim, rattling over frets, and settling in a pocket. */
export function startRouletteBallSound(
  durationMs: number,
  dropAt = 0.58,
  lockAt = 0.8,
): () => void {
  if (getSoundMuted() || durationMs <= 0) {
    return () => {};
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return () => {};
  }

  const timers: number[] = [];
  let stopped = false;
  let noiseSource: AudioBufferSourceNode | null = null;
  let rollGain: GainNode | null = null;
  let rollFilter: BiquadFilterNode | null = null;
  let lfo: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const id of timers) {
      window.clearTimeout(id);
    }
    try {
      if (rollGain) {
        const now = ctx.currentTime;
        rollGain.gain.cancelScheduledValues(now);
        rollGain.gain.setValueAtTime(Math.max(0.001, rollGain.gain.value), now);
        rollGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      }
      noiseSource?.stop(ctx.currentTime + 0.05);
      lfo?.stop(ctx.currentTime + 0.05);
    } catch {
      // ignore already-stopped nodes
    }
    noiseSource?.disconnect();
    rollFilter?.disconnect();
    rollGain?.disconnect();
    lfo?.disconnect();
    lfoGain?.disconnect();
  };

  try {
    const now = ctx.currentTime;
    const dropSec = (durationMs * dropAt) / 1000;
    const lockSec = (durationMs * lockAt) / 1000;

    // 1. Continuous wooden-rim rolling hum via filtered noise
    const bufferLength = Math.max(1, Math.floor(ctx.sampleRate * (lockSec + 0.2)));
    const buffer = ctx.createBuffer(1, bufferLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferLength; i++) {
      // Slight pink-ish smoothing so it sounds like ivory on lacquered wood, not hiss
      const white = Math.random() * 2 - 1;
      last = (last + 0.14 * white) / 1.14;
      data[i] = last * 3.2;
    }

    noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;

    rollFilter = ctx.createBiquadFilter();
    rollFilter.type = "bandpass";
    rollFilter.Q.value = 3.2;
    rollFilter.frequency.setValueAtTime(2100, now);
    rollFilter.frequency.exponentialRampToValueAtTime(980, now + dropSec);
    rollFilter.frequency.exponentialRampToValueAtTime(620, now + lockSec);

    rollGain = ctx.createGain();
    rollGain.gain.setValueAtTime(0.001, now);
    rollGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
    rollGain.gain.setValueAtTime(0.095, now + Math.max(0.08, dropSec * 0.65));
    rollGain.gain.linearRampToValueAtTime(0.055, now + dropSec);
    rollGain.gain.exponentialRampToValueAtTime(0.001, now + lockSec + 0.04);

    // Subtle periodic modulation for ball orbit cadence
    lfo = ctx.createOscillator();
    lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(11, now);
    lfo.frequency.exponentialRampToValueAtTime(3.2, now + dropSec);
    lfoGain.gain.setValueAtTime(0.025, now);
    lfoGain.gain.linearRampToValueAtTime(0.005, now + dropSec);

    lfo.connect(lfoGain);
    lfoGain.connect(rollGain.gain);

    noiseSource.connect(rollFilter);
    rollFilter.connect(rollGain);
    rollGain.connect(ctx.destination);

    noiseSource.start(now);
    noiseSource.stop(now + lockSec + 0.08);
    lfo.start(now);
    lfo.stop(now + lockSec + 0.08);

    // 2. Soft periodic rim-seam ticks while rolling fast (before drop)
    const rimClicks = 10;
    for (let i = 0; i < rimClicks; i++) {
      const p = i / rimClicks;
      const delay = Math.round(durationMs * dropAt * (0.1 + 0.86 * Math.pow(p, 1.35)));
      timers.push(window.setTimeout(() => {
        if (stopped || getSoundMuted()) return;
        playBallClack(ctx, 0.28 * (1 - 0.35 * p), 1.08 + (Math.random() - 0.5) * 0.12);
      }, delay));
    }

    // 3. Decelerating clacks as the ball drops and bounces across pocket dividers
    const dropStartMs = durationMs * dropAt;
    const bounceSpanMs = durationMs * (lockAt - dropAt);
    const bounces = 11;
    for (let i = 0; i < bounces; i++) {
      const p = i / bounces;
      const delay = Math.round(dropStartMs + bounceSpanMs * Math.pow(p, 1.45));
      timers.push(window.setTimeout(() => {
        if (stopped || getSoundMuted()) return;
        playBallClack(ctx, 0.92 - 0.38 * p, 0.95 + (Math.random() - 0.5) * 0.18);
      }, delay));
    }

    // 4. Final settle double-tap inside the winning pocket
    const lockMs = Math.round(durationMs * lockAt);
    timers.push(window.setTimeout(() => {
      if (stopped || getSoundMuted()) return;
      playBallClack(ctx, 0.72, 0.78);
    }, lockMs));
    timers.push(window.setTimeout(() => {
      if (stopped || getSoundMuted()) return;
      playBallClack(ctx, 0.36, 0.72);
    }, lockMs + 85));

    // Auto cleanup after spin finishes
    timers.push(window.setTimeout(stop, durationMs + 50));
  } catch {
    stop();
  }

  return stop;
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
