import { useCallback, useEffect, useRef, useState } from "react";
import type { Play } from "./api";
import type { useDeal } from "./useDeal";

const mutedKey = "poker_sound_muted";
type Cue = "deal" | "card" | "chips" | "turn" | "win" | "finish";

function sound(ctx: AudioContext, cue: Cue) {
  const now = ctx.currentTime;
  function note(hz: number, offset: number, duration: number, level: number) {
    const start = now + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + .005);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }
  if (cue === "deal" || cue === "card") {
    // A short, filtered burst of noise for paper sliding over the felt.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .105), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() - .5) * .21 * Math.sin(Math.PI * i / samples.length);
    }
    for (const offset of cue === "deal" ? [0, .145] : [0]) {
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 2400;
      source.buffer = buffer;
      source.connect(filter).connect(ctx.destination);
      source.start(now + offset);
    }
  } else if (cue === "chips") {
    note(1280, 0, .05, .055);
    note(2200, 0, .035, .023);
    note(1620, .05, .065, .045);
  } else if (cue === "turn") {
    note(587, 0, .15, .09);
    note(880, .1, .23, .07);
  } else if (cue === "win") {
    [523, 659, 784, 1047].forEach((hz, i) => note(hz, i * .085, .32, .075));
  } else {
    note(440, 0, .23, .055);
    note(330, .1, .28, .05);
  }
}

export function usePokerAudio() {
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(mutedKey) === "true"; } catch { return false; }
  });
  const context = useRef<AudioContext | null>(null);
  function stop() {
    const ctx = context.current;
    context.current = null;
    if (ctx) void ctx.close().catch(() => {});
  }
  useEffect(() => stop, []);

  function unlock() {
    try {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      const ctx = context.current ??= new Audio();
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch { /* Audio may be blocked by the browser. */ }
  }
  function toggle() {
    setMuted(!muted);
    try { localStorage.setItem(mutedKey, String(!muted)); } catch { /* Session only. */ }
    if (muted) unlock();
    else stop();
  }
  const play = useCallback((cue: Cue) => {
    const ctx = context.current;
    if (muted || ctx?.state !== "running") return;
    try { sound(ctx, cue); } catch { /* Sound must never interrupt a hand. */ }
  }, [muted]);
  return { muted, toggle, unlock: muted ? undefined : unlock, play };
}

// Compare visible events, not polling responses. Never play back a completed hand on page load.
export function useTableCues(p: Play, deal: ReturnType<typeof useDeal>, play: (cue: Cue) => void) {
  const self = p.players[p.me];
  const startedLive = useRef(p.room.live);
  const mine = p.room.live && p.me === p.turn && !deal.dealing && !self.leaving;
  const previous = useRef({ pot: p.pot, placed: deal.placed, mine: false, result: deal.result, live: false });
  useEffect(() => {
    const last = previous.current;
    previous.current = { pot: p.pot, placed: deal.placed, mine, result: deal.result, live: p.room.live };
    if (!startedLive.current || !self.dealt) return;
    if (p.room.live && !last.live) play("deal");
    if (deal.placed > last.placed) play("card");
    if (p.pot > last.pot) play("chips");
    if (mine && !last.mine) play("turn");
    if (deal.result && !last.result) play(self.awardIndex >= 0 ? "win" : "finish");
  }, [p.pot, p.room.live, deal.placed, deal.result, mine, self.dealt, self.awardIndex, play]);
}
