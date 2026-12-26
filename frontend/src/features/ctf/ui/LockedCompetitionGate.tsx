import { CheckCircle2, Clock, Lock, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { parseCompetitionDate } from "@/shared/lib/competitionWindow";
import type { Competition, RequiredTestAccess } from "@/shared/types/competition";
import { Badge } from "@/shared/ui/Badge/Badge";
import { CompetitionCountdown } from "@/shared/ui/CompetitionCountdown/CompetitionCountdown";
import { cn } from "@/shared/lib/cn";

const formatScoreValue = (value: number | null | undefined): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "0";
  }
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
};

const getTestStatusMeta = (req: RequiredTestAccess) => {
  if (req.passed) {
    return {
      text: `Пройден · ${formatScoreValue(req.bestScore)} / ${req.passingScore} б.`,
      textClass: "text-success",
      icon: "passed" as const,
      actionLabel: null,
      actionVariant: null,
    };
  }
  switch (req.attemptStatus) {
    case "PENDING_REVIEW":
      return {
        text: `Проходной балл: ${req.passingScore} · Ожидает проверки преподавателем`,
        textClass: "text-warning",
        icon: "pending" as const,
        actionLabel: "Статус проверки",
        actionVariant: "secondary" as const,
      };
    case "COMPLETED":
      return {
        text: `Проходной балл: ${req.passingScore} · Набрано ${formatScoreValue(req.bestScore)} б. (недостаточно)`,
        textClass: "text-danger",
        icon: "locked" as const,
        actionLabel: "Результат",
        actionVariant: "secondary" as const,
      };
    case "IN_PROGRESS":
      return {
        text: `Проходной балл: ${req.passingScore} · Попытка в процессе`,
        textClass: "text-primary",
        icon: "pending" as const,
        actionLabel: "Продолжить тест",
        actionVariant: "primary" as const,
      };
    default:
      return {
        text: `Проходной балл: ${req.passingScore} · Не пройден`,
        textClass: "text-muted-foreground",
        icon: "locked" as const,
        actionLabel: "Пройти тест",
        actionVariant: "primary" as const,
      };
  }
};

export interface LockedCompetitionGateProps {
  competition: Competition;
  nowMs: number;
}

export const LockedCompetitionGate = ({ competition, nowMs }: LockedCompetitionGateProps) => {
  const endDate = parseCompetitionDate(competition.endsAt);
  const requiredTests = competition.requiredTests ?? [];
  const skeletonCount = Math.min(6, Math.max(3, competition.tasksCount || 3));
  const subtitle =
    requiredTests.length > 1
      ? "Пройдите все обязательные тесты на проходной балл, чтобы открыть задания CTF."
      : "Пройдите тест на проходной балл, чтобы открыть задания CTF.";

  return (
    <div
      data-testid={`locked-ctf-gate-${competition.id}`}
      className="relative grid overflow-hidden rounded-md border border-border bg-surface"
    >
      {/* Layer 1: Blurred CTF header + skeleton placeholder cards (no real task data in DOM) */}
      <div
        aria-hidden="true"
        className="col-start-1 row-start-1 pointer-events-none select-none space-y-5 p-4 opacity-60 blur-[6px] sm:p-6"
      >
        <div className="flex flex-col items-start justify-between gap-2 border-b border-border pb-3 sm:flex-row sm:items-end">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-xl font-bold text-foreground">{competition.title}</div>
              {competition.testMode && <Badge tone="warning">Тестовое CTF</Badge>}
            </div>
            <div className="h-3.5 w-64 max-w-full rounded-sm bg-muted" />
            <div className="h-3.5 w-44 max-w-full rounded-sm bg-muted" />
          </div>
          <Badge tone="neutral" className="shrink-0 tabular-nums">
            {competition.tasksCount ?? 0} заданий
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-4 rounded-md border border-border bg-bg p-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-5 w-16 rounded-sm bg-muted" />
                  <div className="h-4 w-12 rounded-sm bg-muted" />
                </div>
                <div className="h-5 w-3/4 rounded-sm bg-muted" />
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-sm bg-muted" />
                  <div className="h-3 w-2/3 rounded-sm bg-muted" />
                </div>
              </div>
              <div className="h-8 w-24 rounded-sm bg-muted" />
            </div>
          ))}
        </div>
      </div>

      {/* Layer 2: Centered frosted overlay card */}
      <div className="col-start-1 row-start-1 z-10 flex items-center justify-center bg-bg/45 p-4 backdrop-blur-[2px] sm:p-6">
        <div className="w-full max-w-xl space-y-4 rounded-md border border-border bg-surface/95 p-5 shadow-soft sm:p-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-warning/30 bg-warning/10 text-warning">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <h2 className="text-lg font-bold text-foreground sm:text-xl">
                Доступ к «{competition.title}» ограничен
              </h2>
              {competition.testMode && <Badge tone="warning">Тестовое CTF</Badge>}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
            {endDate && (
              <div className="flex justify-center pt-1">
                <CompetitionCountdown
                  targetDate={endDate}
                  mode="until-end"
                  nowMs={nowMs}
                  variant="compact"
                />
              </div>
            )}
          </div>

          {requiredTests.length > 0 && (
            <ul className="space-y-2.5">
              {requiredTests.map((req) => {
                const meta = getTestStatusMeta(req);
                return (
                  <li
                    key={req.testId}
                    className="flex flex-col gap-3 rounded-sm border border-border bg-muted/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {meta.icon === "passed" ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-success"
                          aria-hidden="true"
                        />
                      ) : meta.icon === "pending" ? (
                        <Clock
                          className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                          aria-hidden="true"
                        />
                      ) : (
                        <Lock
                          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="break-words text-sm font-semibold text-foreground">
                          {req.title}
                        </div>
                        <div className={cn("text-xs font-medium tabular-nums", meta.textClass)}>
                          {meta.text}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 sm:pl-2">
                      {req.passed ? (
                        <Badge tone="success">Пройден</Badge>
                      ) : (
                        <Link
                          to={`/participant/test/${encodeURIComponent(req.testId)}`}
                          className={cn(
                            "inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto",
                            meta.actionVariant === "primary"
                              ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                              : "border border-border bg-surface text-foreground hover:border-primary hover:bg-surface-hover",
                          )}
                        >
                          <span>{meta.actionLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
