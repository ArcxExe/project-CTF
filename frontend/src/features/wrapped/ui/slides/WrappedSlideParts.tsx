import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

export const CURRENCY_ORDER: readonly string[] = ["CTF", "LAB", "KT", "POKER_CHIPS"];

const CURRENCY_LABELS: Record<string, string> = {
  CTF: "CTF",
  LAB: "ЛР",
  KT: "КТ",
  POKER_CHIPS: "Фишки",
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function safeNumber(value: number | null | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function formatInt(value: number | null | undefined): string {
  return String(Math.round(safeNumber(value, 0)));
}

export function formatDecimal(value: number | null | undefined, digits = 1): string {
  const num = safeNumber(value, 0);
  const rounded = Number(num.toFixed(digits));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits);
}

export function formatPercent(value: number | null | undefined): string {
  const clamped = Math.min(100, Math.max(0, safeNumber(value, 0)));
  return formatDecimal(clamped, 1);
}

export function formatSigned(value: number | null | undefined, digits = 1): string {
  const num = safeNumber(value, 0);
  if (num > 0) {
    return `+${formatDecimal(num, digits)}`;
  }
  if (num < 0) {
    return formatDecimal(num, digits);
  }
  return "0";
}

export function formatDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(safeNumber(seconds, 0)));
  if (total < 60) {
    return `${total} сек`;
  }
  const minutes = Math.floor(total / 60);
  const remSeconds = total % 60;
  if (minutes < 60) {
    return remSeconds > 0 ? `${minutes} мин ${remSeconds} сек` : `${minutes} мин`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours} ч ${remMinutes} мин` : `${hours} ч`;
}

export function formatCurrencyUnit(unit: string): string {
  return CURRENCY_LABELS[unit] ?? unit;
}

export function sortCurrencyEntries<T>(record: Record<string, T> | null | undefined): Array<[string, T]> {
  if (!record) {
    return [];
  }
  const entries = Object.entries(record);
  return entries.sort(([a], [b]) => {
    const idxA = CURRENCY_ORDER.indexOf(a);
    const idxB = CURRENCY_ORDER.indexOf(b);
    const rankA = idxA === -1 ? CURRENCY_ORDER.length : idxA;
    const rankB = idxB === -1 ? CURRENCY_ORDER.length : idxB;
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    return a.localeCompare(b);
  });
}

export interface AnimatedNumberProps {
  value: number | null | undefined;
  decimals?: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export const AnimatedNumber = ({
  value,
  decimals = 0,
  durationMs = 650,
  prefix = "",
  suffix = "",
  className,
}: AnimatedNumberProps) => {
  const target = safeNumber(value, 0);
  const shouldSkipAnimation =
    durationMs <= 0 || prefersReducedMotion() || typeof requestAnimationFrame !== "function";

  const [displayValue, setDisplayValue] = useState<number>(shouldSkipAnimation ? target : 0);

  useEffect(() => {
    if (shouldSkipAnimation) {
      setDisplayValue(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startTime) / durationMs));
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayValue(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [target, durationMs, shouldSkipAnimation]);

  const formatted = decimals > 0 ? formatDecimal(displayValue, decimals) : formatInt(displayValue);

  return (
    <span className={cn("wrapped-tabular", className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

export interface SlideShellProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  quote?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export const SlideShell = ({
  eyebrow,
  title,
  subtitle,
  quote,
  icon,
  children,
  className,
}: SlideShellProps) => (
  <div className={cn("wrapped-slide-enter flex flex-1 flex-col justify-between gap-5", className)}>
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="wrapped-glass inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/90">
          {icon}
          <span>{eyebrow}</span>
        </div>
        <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
          {title}
        </h2>
        {subtitle && (
          <p className="max-w-2xl text-sm leading-relaxed text-white/80 sm:text-base">
            {subtitle}
          </p>
        )}
      </div>

      <div>{children}</div>
    </div>

    {quote && quote.trim().length > 0 && <QuoteBanner text={quote} />}
  </div>
);

export interface MetricPillProps {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "positive" | "negative" | "accent";
  className?: string;
}

export const MetricPill = ({
  label,
  value,
  hint,
  tone = "default",
  className,
}: MetricPillProps) => {
  const valueToneClass =
    tone === "positive"
      ? "text-emerald-300"
      : tone === "negative"
        ? "text-rose-300"
        : tone === "accent"
          ? "wrapped-accent-text"
          : "text-white";

  return (
    <div className={cn("wrapped-glass min-w-0 rounded-2xl p-3.5 sm:p-4", className)}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
        {label}
      </div>
      <div
        className={cn(
          "wrapped-tabular mt-1.5 break-words text-xl font-extrabold leading-tight sm:text-2xl",
          valueToneClass,
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-xs leading-snug text-white/70">{hint}</div>}
    </div>
  );
};

export const QuoteBanner = ({ text }: { text: string }) => (
  <blockquote className="wrapped-glass rounded-2xl px-4 py-3 text-xs italic leading-relaxed text-white/85 sm:text-sm">
    «{text.trim()}»
  </blockquote>
);
