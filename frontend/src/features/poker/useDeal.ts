import { useEffect, useState } from "react";

// Each step completes before the next one. Polls can extend a runout without replaying the flop.
const steps = [
  { placed: 0, open: 0, delay: 0 },
  { placed: 1, open: 0, delay: 170 },
  { placed: 2, open: 0, delay: 170 },
  { placed: 3, open: 0, delay: 340 },
  { placed: 3, open: 1, delay: 210 },
  { placed: 3, open: 2, delay: 210 },
  { placed: 3, open: 3, delay: 420 },
  { placed: 3, open: 3, delay: 0 },
  { placed: 4, open: 3, delay: 340 },
  { placed: 4, open: 4, delay: 420 },
  { placed: 4, open: 4, delay: 0 },
  { placed: 5, open: 4, delay: 340 },
  { placed: 5, open: 5, delay: 420 },
  { placed: 5, open: 5, delay: 0 },
];

export function useDeal(length: number, finished: boolean, participating: boolean) {
  const [reduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<"cards" | "result" | "rebuy">("cards");
  const target = length === 0 ? 0 : length * 3 - 2;
  const skip = reduced || !participating;
  const dealing = !skip && step < target;
  const frame = steps[skip ? target : step];

  useEffect(() => {
    if (!dealing) return;
    const timer = setTimeout(() => setStep(n => n + 1), frame.delay);
    return () => clearTimeout(timer);
  }, [dealing, frame]);

  useEffect(() => {
    if (dealing || !finished || !participating || phase === "rebuy") return;
    const timer = setTimeout(() => setPhase(phase === "cards" ? "result" : "rebuy"),
      phase === "cards" ? 850 : 1700);
    return () => clearTimeout(timer);
  }, [dealing, finished, participating, phase]);

  return {
    ...frame, dealing,
    reveal: finished && !dealing,
    result: finished && (!participating || phase !== "cards"),
    rebuy: finished && phase === "rebuy",
  };
}
