import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { color } from "./Crate";
import { label, type Win } from "./api";
import { Emblem } from "./RewardIcon";

const MAX_VISIBLE = 20;
const MAX_ANIMATE_BURST = 6;
const STAGGER_MS = 260;
const SHIFT_DURATION_MS = 420;
const ENTER_GLOW_MS = 700;

function readTranslateX(el: HTMLElement): number {
  const transform = window.getComputedStyle(el).transform;
  if (!transform || transform === "none") return 0;
  if (typeof DOMMatrix === "function") {
    const x = new DOMMatrix(transform).m41;
    return Number.isFinite(x) ? x : 0;
  }
  const m2d = transform.match(/^matrix\(([^)]+)\)$/);
  if (m2d) {
    const parts = m2d[1].split(",").map(Number);
    return Number.isFinite(parts[4]) ? parts[4] : 0;
  }
  const m3d = transform.match(/^matrix3d\(([^)]+)\)$/);
  if (m3d) {
    const parts = m3d[1].split(",").map(Number);
    return Number.isFinite(parts[12]) ? parts[12] : 0;
  }
  return 0;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function LiveFeed({ wins, offline }: { wins: Win[] | null; offline: boolean }) {
  const [displayed, setDisplayed] = useState<Win[]>([]);
  const [enteringIds, setEnteringIds] = useState<number[]>([]);
  const initializedRef = useRef(false);
  const maxSeenIdRef = useRef(0);
  const queueRef = useRef<Win[]>([]);
  const pausedRef = useRef(false);
  const drainTimerRef = useRef<number | null>(null);
  const pendingShiftCountRef = useRef(0);
  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<Animation | null>(null);
  const glowTimersRef = useRef<Map<number, number>>(new Map());

  function clearDrainTimer() {
    if (drainTimerRef.current !== null) {
      window.clearTimeout(drainTimerRef.current);
      drainTimerRef.current = null;
    }
  }

  function cancelTrackAnim() {
    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }
  }

  function clearGlowTimers() {
    for (const timer of glowTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    glowTimersRef.current.clear();
  }

  function markEntering(id: number) {
    const existing = glowTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    setEnteringIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const timer = window.setTimeout(() => {
      glowTimersRef.current.delete(id);
      setEnteringIds((prev) => prev.filter((item) => item !== id));
    }, ENTER_GLOW_MS);
    glowTimersRef.current.set(id, timer);
  }

  function drainNext() {
    if (pausedRef.current || queueRef.current.length === 0) {
      clearDrainTimer();
      return;
    }
    if (queueRef.current.length > MAX_ANIMATE_BURST) {
      const overflow = queueRef.current.splice(0, queueRef.current.length - MAX_ANIMATE_BURST);
      const overflowReversed = [...overflow].reverse();
      const overflowIds = new Set(overflowReversed.map((w) => w.id));
      setDisplayed((prev) => [...overflowReversed, ...prev.filter((w) => !overflowIds.has(w.id))].slice(0, MAX_VISIBLE));
    }
    const next = queueRef.current.shift()!;
    pendingShiftCountRef.current += 1;
    setDisplayed((prev) => [next, ...prev.filter((w) => w.id !== next.id)].slice(0, MAX_VISIBLE));
    markEntering(next.id);
    if (queueRef.current.length > 0) {
      drainTimerRef.current = window.setTimeout(() => {
        drainTimerRef.current = null;
        drainNext();
      }, STAGGER_MS);
    }
  }

  useEffect(() => {
    if (wins === null) return;
    if (!initializedRef.current) {
      initializedRef.current = true;
      maxSeenIdRef.current = wins.reduce((m, w) => Math.max(m, w.id), 0);
      setDisplayed(wins.slice(0, MAX_VISIBLE));
      return;
    }
    if (wins.length === 0) {
      clearDrainTimer();
      queueRef.current = [];
      cancelTrackAnim();
      clearGlowTimers();
      setEnteringIds([]);
      pendingShiftCountRef.current = 0;
      setDisplayed([]);
      return;
    }
    const incomingIds = new Set(wins.map((w) => w.id));
    if (wins.length < MAX_VISIBLE) {
      setDisplayed((prev) => {
        const kept = prev.filter((w) => incomingIds.has(w.id));
        return kept.length === prev.length ? prev : kept;
      });
    }
    const fresh = wins.filter((w) => w.id > maxSeenIdRef.current);
    if (fresh.length === 0) return;
    maxSeenIdRef.current = fresh.reduce((m, w) => Math.max(m, w.id), maxSeenIdRef.current);
    const orderedFresh = [...fresh].sort((a, b) => a.id - b.id);
    if (orderedFresh.length > MAX_ANIMATE_BURST) {
      const backlog = orderedFresh.slice(0, orderedFresh.length - MAX_ANIMATE_BURST);
      const recent = orderedFresh.slice(-MAX_ANIMATE_BURST);
      const backlogReversed = [...backlog].reverse();
      const backlogIds = new Set(backlogReversed.map((w) => w.id));
      setDisplayed((prev) => [...backlogReversed, ...prev.filter((w) => !backlogIds.has(w.id))].slice(0, MAX_VISIBLE));
      queueRef.current.push(...recent);
    } else {
      queueRef.current.push(...orderedFresh);
    }
    if (!pausedRef.current && drainTimerRef.current === null) {
      drainNext();
    }
  }, [wins]);

  useEffect(() => {
    return () => {
      clearDrainTimer();
      cancelTrackAnim();
      clearGlowTimers();
    };
  }, []);

  useLayoutEffect(() => {
    const count = pendingShiftCountRef.current;
    if (count <= 0) return;
    pendingShiftCountRef.current = 0;

    const reduced = prefersReducedMotion();
    const strip = stripRef.current;
    if (strip && strip.scrollLeft > 0) {
      if (typeof strip.scrollTo === "function") {
        strip.scrollTo({ left: 0, behavior: reduced ? "auto" : "smooth" });
      } else {
        strip.scrollLeft = 0;
      }
    }

    const track = trackRef.current;
    if (reduced || !track || typeof track.animate !== "function") return;

    const cards = track.children;
    let dx = 0;
    if (cards.length > count) {
      dx = (cards[count] as HTMLElement).offsetLeft - (cards[0] as HTMLElement).offsetLeft;
    } else if (cards.length > 0) {
      dx = (cards[0] as HTMLElement).offsetWidth * count;
    }
    if (dx <= 0) return;

    const currentX = animRef.current ? readTranslateX(track) : 0;
    cancelTrackAnim();
    const startX = currentX - dx;
    const anim = track.animate(
      [{ transform: `translateX(${startX}px)` }, { transform: "translateX(0px)" }],
      { duration: SHIFT_DURATION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    animRef.current = anim;
    anim.onfinish = () => {
      if (animRef.current === anim) animRef.current = null;
    };
    anim.oncancel = () => {
      if (animRef.current === anim) animRef.current = null;
    };
  }, [displayed]);

  const pause = () => {
    pausedRef.current = true;
    clearDrainTimer();
  };

  const resume = () => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    if (queueRef.current.length > 0 && drainTimerRef.current === null) {
      drainNext();
    }
  };

  return (
    <section className="drop-live" aria-label="Последние открытия">
      <strong><Radio size={19}/>{offline ? "Пауза" : "LIVE"}</strong>
      <div
        className="drop-strip"
        ref={stripRef}
        onMouseEnter={pause}
        onMouseLeave={resume}
        onTouchStart={pause}
        onTouchEnd={resume}
        onTouchCancel={resume}
      >
        {!displayed.length ? (
          <span>{offline ? "Лента временно недоступна" : "Здесь появятся первые открытия"}</span>
        ) : (
          <div className="drop-strip-track" ref={trackRef}>
            {displayed.map((w) => (
              <button
                key={w.id}
                className={enteringIds.includes(w.id) ? "drop-live-enter" : undefined}
                style={color(w.theme)}
                title={label(w) + " · " + w.player}
                aria-label={label(w) + " · " + w.player}
                onClick={(e) => e.currentTarget.focus()}
              >
                <Emblem item={w}/>
                <span><b>{label(w, true)}</b>
                  <small>{w.title}</small><strong>{w.player}</strong></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
