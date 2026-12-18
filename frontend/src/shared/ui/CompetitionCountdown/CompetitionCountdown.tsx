import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export interface CountdownParts {
  remainingMs: number;
  isExpired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export const getCountdownParts = (targetDate: Date, nowMs: number): CountdownParts => {
  const remainingMs = Math.max(0, targetDate.getTime() - nowMs);
  const isExpired = remainingMs <= 0;
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    remainingMs,
    isExpired,
    days,
    hours,
    minutes,
    seconds,
  };
};

export const useCurrentTime = (enabled = true, intervalMs = 1000): number => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) {
      return;
    }

    setNowMs(Date.now());
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [enabled, intervalMs]);

  return nowMs;
};

const padTwo = (value: number): string => String(value).padStart(2, "0");

export interface CompetitionCountdownProps {
  targetDate: Date;
  mode: "until-start" | "until-end";
  nowMs: number;
  variant?: "card" | "compact";
  className?: string;
}

const MINUTE_MS = 60 * 1000;

export const CompetitionCountdown = ({
  targetDate,
  mode,
  nowMs,
  variant = "card",
  className,
}: CompetitionCountdownProps) => {
  const { remainingMs, isExpired, days, hours, minutes, seconds } = getCountdownParts(
    targetDate,
    nowMs,
  );

  if (variant === "compact") {
    let toneClass = "border-primary/30 bg-blue-500/[0.10] text-primary";
    if (mode === "until-end") {
      if (isExpired || remainingMs <= 15 * MINUTE_MS) {
        toneClass = "border-red-500/30 bg-red-500/[0.12] text-danger";
      } else if (remainingMs <= 60 * MINUTE_MS) {
        toneClass = "border-amber-500/30 bg-amber-500/[0.12] text-warning";
      }
    } else if (!isExpired) {
      toneClass = "border-amber-500/30 bg-amber-500/[0.12] text-warning";
    }

    const formattedTime =
      days > 0
        ? `${days}д ${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)}`
        : `${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)}`;

    const label = mode === "until-end" ? "До завершения:" : "До начала:";
    const expiredLabel = mode === "until-end" ? "Время истекло" : "Соревнование начинается...";

    return (
      <div
        className={cn(
          "inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-xs font-semibold tabular-nums",
          toneClass,
          className,
        )}
        role="timer"
        aria-live="off"
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {isExpired ? (
          <span>{expiredLabel}</span>
        ) : (
          <span>
            {label} <span className="font-bold">{formattedTime}</span>
          </span>
        )}
      </div>
    );
  }

  const headerLabel =
    mode === "until-start" ? "До начала соревнования" : "До завершения соревнования";
  const expiredLabel =
    mode === "until-start" ? "Соревнование начинается..." : "Время истекло";

  const segments = [
    ...(days > 0 ? [{ value: String(days), label: "Дн" }] : []),
    { value: padTwo(hours), label: "Ч" },
    { value: padTwo(minutes), label: "Мин" },
    { value: padTwo(seconds), label: "Сек" },
  ];

  let cardContainerClass = "border-amber-500/30 bg-amber-500/[0.08]";
  let cardHeaderClass = "text-warning";
  let cardTileClass = "border-amber-500/20";

  if (mode === "until-end") {
    if (isExpired || remainingMs <= 15 * MINUTE_MS) {
      cardContainerClass = "border-red-500/30 bg-red-500/[0.08]";
      cardHeaderClass = "text-danger";
      cardTileClass = "border-red-500/20";
    } else if (remainingMs <= 60 * MINUTE_MS) {
      cardContainerClass = "border-amber-500/30 bg-amber-500/[0.08]";
      cardHeaderClass = "text-warning";
      cardTileClass = "border-amber-500/20";
    } else {
      cardContainerClass = "border-primary/30 bg-blue-500/[0.08]";
      cardHeaderClass = "text-primary";
      cardTileClass = "border-primary/20";
    }
  }

  return (
    <div
      className={cn(
        "rounded-sm border p-3.5",
        cardContainerClass,
        className,
      )}
      role="timer"
      aria-live="off"
    >
      <div className={cn("flex items-center gap-2 text-xs font-semibold", cardHeaderClass)}>
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{headerLabel}</span>
      </div>

      {isExpired ? (
        <p className={cn("mt-2.5 text-sm font-semibold", cardHeaderClass)}>{expiredLabel}</p>
      ) : (
        <div
          className={cn(
            "mt-2.5 grid gap-2 tabular-nums",
            days > 0 ? "grid-cols-4" : "grid-cols-3",
          )}
        >
          {segments.map((segment) => (
            <div
              key={segment.label}
              className={cn(
                "rounded-sm border bg-surface/80 px-2.5 py-1.5 text-center",
                cardTileClass,
              )}
            >
              <div className="text-lg font-bold leading-tight text-foreground sm:text-xl">
                {segment.value}
              </div>
              <div className="text-[11px] font-medium text-muted-foreground">{segment.label}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
