import type { Result } from "./api";

export type DropSound = "tick" | "open" | "win" | "rare" | "penalty";
export type DropOutcome = "win" | "rare" | "penalty";

const MUTED_KEY = "drop_sound_muted";

const SOUND_URLS: Record<DropSound, string> = {
  tick: "/sounds/drop/tick.mp3",
  open: "/sounds/drop/open.mp3",
  win: "/sounds/drop/win.mp3?v=2",
  rare: "/sounds/drop/rare.mp3?v=2",
  penalty: "/sounds/drop/penalty.mp3",
};

// Gains balanced against measured RMS (penalty is ~3x louder than win/rare in the source clip).
const SOUND_GAINS: Record<DropSound, number> = {
  tick: 0.45,
  open: 0.65,
  win: 0.45,
  rare: 0.48,
  penalty: 0.34,
};

let audioCtx: AudioContext | null = null;
const buffers = new Map<DropSound, AudioBuffer>();
const loading = new Map<DropSound, Promise<AudioBuffer | null>>();
const failedAt = new Map<DropSound, number>();
const RETRY_COOLDOWN_MS = 30_000;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioCtx) audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

export function isDropMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setDropMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTED_KEY, muted ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}

export function unlockDropAudio(): void {
  const ctx = getContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

function loadBuffer(name: DropSound): Promise<AudioBuffer | null> {
  const cached = buffers.get(name);
  if (cached) return Promise.resolve(cached);
  const existing = loading.get(name);
  if (existing) return existing;
  const lastFail = failedAt.get(name);
  if (lastFail && Date.now() - lastFail < RETRY_COOLDOWN_MS) return Promise.resolve(null);
  if (typeof fetch === "undefined") return Promise.resolve(null);
  const ctx = getContext();
  if (!ctx) return Promise.resolve(null);

  const promise = fetch(SOUND_URLS[name])
    .then(res => {
      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || contentType.includes("text/html")) return null;
      return res.arrayBuffer();
    })
    .then(data => (data ? ctx.decodeAudioData(data) : null))
    .then(buffer => {
      if (buffer) {
        buffers.set(name, buffer);
        failedAt.delete(name);
      } else {
        failedAt.set(name, Date.now());
      }
      return buffer;
    })
    .catch(() => {
      failedAt.set(name, Date.now());
      return null;
    })
    .finally(() => {
      loading.delete(name);
    });
  loading.set(name, promise);
  return promise;
}

export function preloadDropAudio(): void {
  if (!getContext() || typeof fetch === "undefined") return;
  (Object.keys(SOUND_URLS) as DropSound[]).forEach(name => {
    void loadBuffer(name);
  });
}

function playBuffer(name: DropSound, volumeScale = 1, playbackRate = 1): void {
  if (isDropMuted()) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  const run = (buffer: AudioBuffer | null) => {
    if (!buffer || isDropMuted()) return;
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;
      gain.gain.value = SOUND_GAINS[name] * volumeScale;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    } catch {
      // ignore playback errors
    }
  };
  const cached = buffers.get(name);
  if (cached) run(cached);
  else void loadBuffer(name).then(run);
}

export function playDropSound(name: DropSound, volumeScale = 1): void {
  const rate = name === "tick" ? 0.95 + Math.random() * 0.1 : 1;
  playBuffer(name, volumeScale, rate);
}

// Match `.drop-reel > div` in drop.css: cubic-bezier(0.13, 0.63, 0.17, 1), -3.5 -> -22.5 cards.
function cubicBezier(p1: number, p2: number, t: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

function invertBezierX(target: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (cubicBezier(0.13, 0.17, mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Solve when progress(t) = y for monotonic ease-out curve.
export function solveDropTickTimes(durationMs: number, cards = 19): number[] {
  if (durationMs <= 0 || cards <= 0) return [];
  const times: number[] = [];
  for (let k = 0; k < cards; k++) {
    const targetProgress = (k + 0.5) / cards;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (cubicBezier(0.63, 1, invertBezierX(mid)) < targetProgress) lo = mid;
      else hi = mid;
    }
    times.push(Math.round(((lo + hi) / 2) * durationMs));
  }
  return times;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

export function startDropReelAudio(durationMs: number, multi = false): () => void {
  if (durationMs <= 0 || prefersReducedMotion()) return () => {};
  preloadDropAudio();
  let stopped = false;
  const volumeScale = multi ? 0.78 : 1;
  const timers = solveDropTickTimes(durationMs).map(delay =>
    window.setTimeout(() => {
      if (!stopped && !isDropMuted()) playDropSound("tick", volumeScale);
    }, delay),
  );
  return () => {
    stopped = true;
    timers.forEach(clearTimeout);
  };
}

export function classifyDropOutcome(rows: Result[]): DropOutcome {
  if (rows.some(r => r.prize === "EXAM_5" || r.prize === "LAB_MAX" || r.prize === "KT_MAX")) {
    return "rare";
  }
  if (
    rows.some(
      r =>
        r.prize === "EXAM_4" ||
        r.prize.startsWith("ADD_") ||
        (r.prize === "EXAM_3" && (r.oldGrade == null || (r.newGrade ?? 0) > r.oldGrade)),
    )
  ) {
    return "win";
  }
  return "penalty";
}
