import { useEffect, useRef, useState } from "react";
import type { Tier } from "./winSequence";

const key = "dodep.slots.muted";
export const reelStopMs = (column: number) => 880 + 180 * column;
export const spinMs = reelStopMs(4) + 50;

const buses = new WeakMap<AudioContext,GainNode>();
function output(ctx: AudioContext) {
  let bus = buses.get(ctx);
  if (!bus) {
    bus = ctx.createGain();
    bus.gain.value = .8;
    bus.connect(ctx.destination);
    buses.set(ctx,bus);
  }
  return bus;
}

function tone(ctx: AudioContext, offset: number, pitch: number, duration: number, volume: number,
              wave: OscillatorType = "sine", end = pitch) {
  const start = ctx.currentTime + offset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(pitch, start);
  if (pitch !== end) osc.frequency.exponentialRampToValueAtTime(end, start + duration);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + .004);
  gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
  osc.connect(gain).connect(output(ctx));
  osc.start(start);
  osc.stop(start + duration + .01);
}

function bell(ctx: AudioContext, offset: number, pitch: number, strength=1) {
  tone(ctx, offset, pitch, .54, .09*strength);
  tone(ctx, offset, pitch * 2.01, .2, .028*strength);
  tone(ctx, offset, pitch * 3.9, .09, .012*strength);
  tone(ctx, offset+.11, pitch, .34, .016*strength);
}

const noise = new WeakMap<AudioContext,AudioBuffer>();
function rush(ctx:AudioContext, offset:number, duration:number, frequency:number, level:number) {
  let buffer = noise.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i=0;i<samples.length;i++) samples[i] = 2*Math.random()-1;
    noise.set(ctx,buffer);
  }
  const start = ctx.currentTime+offset;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequency,start);
  filter.frequency.exponentialRampToValueAtTime(frequency*.31,start+duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0,start);
  gain.gain.linearRampToValueAtTime(level,start+Math.min(.06,duration*.1));
  gain.gain.linearRampToValueAtTime(level*.5,start+duration*.66);
  gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
  source.connect(filter).connect(gain).connect(output(ctx));
  source.start(start);
  source.stop(start+duration);
}

const notes = { count:330, big:392, super:494, mega:587, jackpot:784 };

export function useSlotSound() {
  const [muted,setMuted] = useState(() => {
    try { return localStorage.getItem(key) === "true"; } catch { return false; }
  });
  const audio = useRef<AudioContext>();
  function stop() {
    const ctx = audio.current;
    audio.current = undefined;
    if (ctx) void ctx.close().catch(() => {});
  }
  useEffect(() => stop, []);

  // Only a user gesture may create a context. Muting cancels queued notes immediately.
  function play(effect: (ctx: AudioContext) => void, unlock = false) {
    try {
      if (unlock && !audio.current) {
        const Audio = window.AudioContext ?? (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
        if (Audio) audio.current = new Audio();
      }
      const ctx = audio.current;
      if (!ctx || ctx.state === "closed") return;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      effect(ctx);
    } catch { /* Audio availability must never affect a wager. */ }
  }

  function toggle() {
    if (muted) play(ctx => bell(ctx, 0, 880), true);
    else stop();
    try { localStorage.setItem(key,String(!muted)); } catch { /* Session only. */ }
    setMuted(!muted);
  }

  function start() {
    hush();
    if (!muted) play(ctx => {
      tone(ctx, 0, 230, .09, .12, "triangle", 55);
      tone(ctx, .035, 1300, .11, .04, "sine", 750);
      rush(ctx,0,.065,2600,.11);
      tone(ctx,.06,230,.25,.045,"triangle",660);
    }, true);
  }

  function roll() {
    play(ctx => {
      rush(ctx,0,1.6,1100,.13);
      tone(ctx,0,128,1.6,.06,"triangle",52);
      // Spaced escapement clicks and one heavier latch per reel, on the same timeline as the CSS.
      for (let i = 0; i < 32; i++) {
        const t = i / 32;
        tone(ctx, .032*i + .55*t*t, 840 - 320*t, .027, .05 - .03*t, "triangle", 160);
      }
      for (let col = 0; col < 5; col++) {
        const at = reelStopMs(col) / 1000;
        tone(ctx, at, 290, .09, .14, "triangle", 65);
        tone(ctx, at + .012, 1200 + 70*col, .048, .048, "triangle", 320);
        rush(ctx,at,.07,2200,.19);
        tone(ctx,at,118,.13,.16,"sine",44);
        bell(ctx,at+.018,[523,587,659,784,880][col],.34);
      }
    });
  }

  function result(multiplier: number, bonus: boolean) {
    play(ctx => {
      if (!multiplier) {
        tone(ctx, 0, 240, .17, .055, "triangle", 120);
        return;
      }
      const melody = bonus ? [523,659,784,988,1175,1568] : [659,784,1047,1319];
      melody.forEach((pitch,i) => bell(ctx, i*.085, pitch));
      tone(ctx,0,196,.5,.085,"triangle");
    });
  }

  function hush() {
    play(ctx=>{
      const bus = buses.get(ctx);
      if (!bus) return;
      bus.gain.setTargetAtTime(0,ctx.currentTime,.008);
      buses.delete(ctx);
      window.setTimeout(()=>bus.disconnect(),80);
    });
  }
  function tick(tier:Tier) {
    play(ctx=>{
      const pitch = notes[tier]*(2.9+Math.random()*.32);
      tone(ctx,0,pitch,.08,.035);
      tone(ctx,.016,pitch*1.48,.085,.022);
    });
  }
  function stage(tier:Tier,speed=1) {
    play(ctx=>{
      const root = notes[tier];
      const jackpot = tier==="jackpot";
      const melody = jackpot ? [1,1.25,1.5,2,1.5,2,2.5,3,2,2.5,3,4]
        : tier==="count" ? [1,1.5] : [1,1.25,1.5,2];
      melody.forEach((n,i)=>bell(ctx,.082*i/speed,root*n));
      for (const n of [1,1.25,1.5]) tone(ctx,0,root*n/2,(jackpot?2.2:.78)/speed,.054,"triangle");
      if (jackpot) {
        for (const at of [0,.2,.61,1.03,1.25,1.66,1.87]) {
          rush(ctx,at/speed,.42/speed,1600,.1);
          tone(ctx,at/speed,155,.36/speed,.11,"sine",35);
        }
        for (let i=0;i<26;i++) bell(ctx,(1+i*.04)/speed,1200+Math.random()*820,.24);
      }
    });
  }
  return { muted, toggle, start, roll, result, stage, tick, hush };
}
