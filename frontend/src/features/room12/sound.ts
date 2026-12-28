import { getAudioContext } from "@/features/lottery/lib/casinoAudio";
import type { Game } from "./duel";

// Short filtered noise bursts for the relay, empty chamber and impact.
export function sound(phase: Game["phase"]) {
  if (phase.kind === "turn") return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const burst = (delay: number, duration: number, hz: number, level: number) => {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hz;
    const gain = ctx.createGain();
    const time = ctx.currentTime + delay;
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(time);
  };
  const tone = (hz: number, to: number, level: number, duration: number, delay = 0) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const time = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(hz, time);
    osc.frequency.exponentialRampToValueAtTime(to, time + duration);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration);
  };
  try {
    if (phase.kind === "eject" && phase.target) {
      burst(.51, .16, 1160, .42);
      burst(.75, .12, 2450, .36);
      burst(.81, .09, 460, .65);
    }
    if ((phase.kind === "use" && phase.item === "cuffs") || phase.kind === "skip") {
      const click = phase.kind === "skip" ? .35 : .81;
      for (const offset of [0, .08, .31, .37]) {
        burst(click + offset, .1, 3100, .34);
        tone(2460, 1820, .045, .09, click + offset);
      }
    } else if (phase.kind === "health") {
      tone(890, 320, .12, .36, .55);
    } else if (phase.kind === "use" || phase.kind === "end" || phase.kind === "show") {
      tone(1600, 1450, .06, .16);
    } else if (phase.kind === "eject" && phase.target && phase.shell === "live") {
      tone(135, 36, .45, .4);
      burst(0, .32, 1200, .54);
      burst(.01, .85, 160, 1.25);
    } else if (phase.kind === "eject" && phase.target) {
      burst(0, .055, 3200, .22);
      tone(2380, 1760, .08, .065);
    } else {
      burst(0, .17, 540, .36);
      burst(.13, .12, 2200, .21);
    }
  } catch {
    // ignore audio errors
  }
}
