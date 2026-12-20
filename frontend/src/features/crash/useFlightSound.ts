import { useEffect, useRef, useState } from "react";

// Keep the rocket's mixer independent of the wheel and blackjack.
const key = "dodep.rocket.muted";

function engine(ctx: AudioContext) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const jet = ctx.createBufferSource();
  jet.buffer = noise;
  jet.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(180, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 1.2);
  const volume = ctx.createGain();
  volume.gain.setValueAtTime(0, ctx.currentTime);
  volume.gain.linearRampToValueAtTime(0.21, ctx.currentTime + 0.25);
  volume.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 1.5);
  jet.connect(filter).connect(volume).connect(ctx.destination);
  jet.start();
  return () => {
    if (ctx.state === "closed") return;
    volume.gain.cancelScheduledValues(ctx.currentTime);
    volume.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    jet.stop(ctx.currentTime + 0.12);
  };
}

export function useFlightSound(flightId?: string) {
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(key) === "true"; } catch { return false; }
  });
  const audio = useRef<AudioContext>();
  function stop() {
    const ctx = audio.current;
    audio.current = undefined;
    if (ctx) void ctx.close().catch(() => {});
  }
  function unlock() {
    try {
      if (!window.AudioContext) return;
      const ctx = audio.current ??= new AudioContext();
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    } catch { /* Browsers may block playback. */ }
  }
  useEffect(() => stop, []);
  useEffect(() => {
    if (muted || !flightId) return;
    unlock();
    if (audio.current) return engine(audio.current);
  }, [muted, flightId]);

  function result(lost: boolean) {
    const ctx = audio.current;
    if (!ctx || ctx.state !== "running") return;
    const notes = lost ? [220, 125] : [523,659,784,1047];
    notes.forEach((pitch,i) => {
      const at = ctx.currentTime + i * 0.085;
      const note = ctx.createOscillator();
      note.type = lost ? "triangle" : "sine";
      note.frequency.setValueAtTime(pitch, at);
      if (lost) note.frequency.exponentialRampToValueAtTime(45, at + 0.4);
      const volume = ctx.createGain();
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.1, at + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.46);
      note.connect(volume).connect(ctx.destination);
      note.start(at);
      note.stop(at + 0.48);
    });
  }
  function toggle() {
    if (muted) unlock(); else stop();
    try { localStorage.setItem(key, String(!muted)); } catch { /* Session only. */ }
    setMuted(!muted);
  }
  return { muted, toggle, result, start: () => { if (!muted) unlock(); } };
}
