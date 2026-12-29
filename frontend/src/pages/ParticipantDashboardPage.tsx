import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  Clock,
  Flag,
  FlaskConical,
  FolderOpen,
  MapPin,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  formatRemainingDuration,
  formatSessionDate,
  formatTimeRange,
} from "@/features/schedule/lib/calendarExport";
import {
  calculateWhatIf,
  createInitialWhatIfInput,
  isWhatIfModified,
  resolveWhatIfContext,
  type WhatIfInput,
} from "@/features/grading/whatIfCalculator";
import { WhatIfCalculator } from "@/features/grading/WhatIfCalculator";
import { StudentOnboardingCard } from "@/features/onboarding/StudentOnboardingCard";
import { useWrappedStatus } from "@/features/wrapped/model/useWrappedStatus";
import {
  studentDashboardApi,
  type StudentDashboardGradeTarget,
  type StudentDashboardResponse,
} from "@/shared/api/services/studentDashboard";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const BINDING_STATUS_BANNERS: Record<string, { title: string; description: string; toneClass: string }> = {
  PENDING_BINDING_VERIFICATION: {
    title: "Ожидается подтверждение привязки",
    description:
      "Ваша учётная запись ещё не подтверждена преподавателем. До подтверждения запуск тестов и отправка флагов CTF временно недоступны.",
    toneClass: "border-amber-500/30 bg-amber-500/[0.12] text-warning",
  },
  UNLINKED: {
    title: "Профиль студента не привязан",
    description:
      "Учётная запись не связана с карточкой студента. Обратитесь к преподавателю или администратору курса.",
    toneClass: "border-amber-500/30 bg-amber-500/[0.12] text-warning",
  },
  BLOCKED: {
    title: "Учётная запись заблокирована",
    description: "Доступ к учебным активностям ограничен. Обратитесь к преподавателю или администратору.",
    toneClass: "border-red-500/30 bg-red-500/[0.12] text-danger",
  },
  DISQUALIFIED: {
    title: "Учётная запись дисквалифицирована",
    description: "Итоговые баллы обнулены до решения преподавателя.",
    toneClass: "border-red-500/30 bg-red-500/[0.12] text-danger",
  },
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return "Без ограничения";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }
  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatScore(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) {
    return "0";
  }
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

function formatPoints(value: number | null | undefined): string {
  const num = Math.max(0, Number(value ?? 0));
  const formatted = formatScore(num);
  if (!Number.isInteger(Number(formatted))) {
    return `${formatted} балла`;
  }
  const abs = Math.abs(Math.round(Number(formatted)));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return `${formatted} баллов`;
  }
  if (mod10 === 1) {
    return `${formatted} балл`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${formatted} балла`;
  }
  return `${formatted} баллов`;
}

function resolveGradeTargets(data: StudentDashboardResponse): StudentDashboardGradeTarget[] {
  if (Array.isArray(data.gradeTargets) && data.gradeTargets.length > 0) {
    return [...data.gradeTargets].sort((a, b) => a.grade - b.grade);
  }
  const score = Number(data.totalScore ?? 0);
  const currentGrade = data.currentGrade;
  return [
    { grade: 3, threshold: 50 },
    { grade: 4, threshold: 70 },
    { grade: 5, threshold: 85 },
  ].map(({ grade, threshold }) => ({
    grade,
    threshold,
    pointsRemaining: Number(Math.max(0, threshold - score).toFixed(2)),
    achieved: currentGrade !== null && currentGrade >= grade,
  }));
}

const INACTIVE_BINDING_STATUSES = new Set([
  "PENDING_BINDING_VERIFICATION",
  "UNLINKED",
  "BLOCKED",
  "DISQUALIFIED",
]);

export const ParticipantDashboardPage = () => {
  const { push } = useToastStore();
  const currentUser = useAuthStore((state) => state.currentUser);
  const { status: wrappedStatus } = useWrappedStatus(true);
  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [whatIfInput, setWhatIfInput] = useState<WhatIfInput | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await studentDashboardApi.getDashboard();
      setData(response);
      setWhatIfInput(null);
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message.trim()
          ? error.message
          : "Не удалось загрузить главную страницу";
      setLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const whatIfContext = useMemo(() => (data ? resolveWhatIfContext(data) : null), [data]);
  const initialWhatIfInput = useMemo(
    () => (data && whatIfContext ? createInitialWhatIfInput(data, whatIfContext) : null),
    [data, whatIfContext],
  );
  const activeWhatIfInput = whatIfInput ?? initialWhatIfInput;
  const whatIfResult = useMemo(
    () =>
      activeWhatIfInput && whatIfContext
        ? calculateWhatIf(activeWhatIfInput, whatIfContext)
        : null,
    [activeWhatIfInput, whatIfContext],
  );

  if (isLoading) {
    return <Loader label="Загружаем сводку..." />;
  }

  if (loadError || !data) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Что делать сейчас"
          subtitle="Сводка вашего прогресса и ближайшие учебные задачи."
        />
        <Card>
          <div
            role="alert"
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <div className="space-y-1">
                <p className="m-0 text-sm font-semibold text-foreground">
                  Не удалось загрузить сводку студента
                </p>
                <p className="m-0 text-sm text-muted-foreground">
                  {loadError ?? "Попробуйте повторить загрузку через несколько секунд."}
                </p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => void loadDashboard()}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Повторить</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const normalizedBinding = (data.bindingStatus ?? "").toUpperCase();
  const bindingBanner = BINDING_STATUS_BANNERS[normalizedBinding];
  const canUseCalculator = !INACTIVE_BINDING_STATUSES.has(normalizedBinding);
  const isModified =
    Boolean(activeWhatIfInput && initialWhatIfInput) &&
    isWhatIfModified(activeWhatIfInput!, initialWhatIfInput!);
  const isPreviewActive =
    canUseCalculator && isCalculatorOpen && isModified && whatIfResult !== null;

  const displayedTotalScore = isPreviewActive ? whatIfResult.sScore : Number(data.totalScore ?? 0);
  const displayedGrade = isPreviewActive ? whatIfResult.finalGrade : data.currentGrade;
  const displayedNextGrade = isPreviewActive ? whatIfResult.nextGrade : data.nextGrade;
  const displayedPointsToNext = isPreviewActive
    ? whatIfResult.pointsToNextGrade
    : data.pointsToNextGrade;
  const scoreDelta = isPreviewActive
    ? Math.round((whatIfResult.sScore - Number(data.totalScore ?? 0) + Number.EPSILON) * 100) / 100
    : 0;

  const progressPercent = Math.min(100, Math.max(0, displayedTotalScore));
  const gradeTargets = isPreviewActive ? whatIfResult.gradeTargets : resolveGradeTargets(data);
  const labsTotal = Math.max(1, data.labsSummary.totalCount || 8);
  const labsPercent = Math.min(100, Math.max(0, (data.labsSummary.completedCount / labsTotal) * 100));
  const subtitleParts = [data.fullName, data.groupName].filter(Boolean);

  const handleToggleCalculator = () => {
    setIsCalculatorOpen((prev) => {
      const next = !prev;
      if (next && initialWhatIfInput) {
        setWhatIfInput(initialWhatIfInput);
      }
      return next;
    });
  };

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Что делать сейчас"
        subtitle={
          subtitleParts.length > 0
            ? subtitleParts.join(" · ")
            : "Сводка вашего прогресса и ближайшие учебные задачи."
        }
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadDashboard()}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Обновить</span>
          </Button>
        }
      />

      {bindingBanner && (
        <div
          role="status"
          className={cn(
            "flex items-start gap-3 rounded-sm border px-4 py-3 text-sm leading-relaxed",
            bindingBanner.toneClass,
          )}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-semibold">{bindingBanner.title}</div>
            <div>{bindingBanner.description}</div>
          </div>
        </div>
      )}

      {currentUser?.id && (
        <StudentOnboardingCard
          userId={currentUser.id}
          bindingStatus={data.bindingStatus}
          dashboard={data}
        />
      )}

      {data.currentSession ? (
        <Link
          to={`/participant/schedule?session=${data.currentSession.id}`}
          data-testid="current-class-banner"
          className="group flex flex-col gap-3 rounded-md border border-primary/50 bg-primary/[0.08] px-4 py-3.5 transition-colors hover:border-primary hover:bg-primary/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="success">Идёт сейчас</Badge>
              <Badge tone={data.currentSession.sessionType === "LECTURE" ? "info" : "neutral"}>
                {data.currentSession.sessionType === "LECTURE" ? "Лекция" : "Практика"} №
                {data.currentSession.cycleNumber}
              </Badge>
              <span className="text-xs font-semibold text-primary tabular-nums">
                {formatRemainingDuration(data.currentSession.endsAt, nowMs)}
              </span>
              {data.currentSession.myAttendanceStatus === "SELF_MARKED" && (
                <Badge tone="info">О — отмечено</Badge>
              )}
              {data.currentSession.myAttendanceStatus === "PRESENT" && (
                <Badge tone="success">П — присутствовал</Badge>
              )}
            </div>
            <div className="text-base font-semibold text-foreground">
              {data.currentSession.title}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {formatTimeRange(data.currentSession.startsAt, data.currentSession.endsAt)}
              </span>
              {data.currentSession.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {data.currentSession.location}
                </span>
              )}
              {data.currentSession.materialsCount > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Материалов: {data.currentSession.materialsCount}
                </span>
              )}
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground sm:self-center">
            <span>{data.currentSession.canCheckIn ? "Открыть и отметиться" : "Открыть пару"}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>
      ) : data.nextSession ? (
        <Link
          to={`/participant/schedule?session=${data.nextSession.id}`}
          data-testid="next-class-strip"
          className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-muted/50 px-4 py-2.5 text-sm transition-colors hover:border-primary hover:bg-surface-hover"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="text-muted-foreground">Ближайшее занятие:</span>
            <strong className="truncate text-foreground">
              {data.nextSession.sessionType === "LECTURE" ? "Лекция" : "Практика"} №
              {data.nextSession.cycleNumber} — {data.nextSession.title}
            </strong>
            <span className="text-xs text-muted-foreground capitalize tabular-nums">
              {formatSessionDate(data.nextSession.startsAt)},{" "}
              {formatTimeRange(data.nextSession.startsAt, data.nextSession.endsAt)}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            Открыть <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>
      ) : null}

      {wrappedStatus?.available && wrappedStatus.showBanner && (
        <Link
          to="/participant/wrapped"
          className="group relative flex flex-col gap-3 overflow-hidden rounded-md border border-indigo-400/30 bg-gradient-to-r from-[#0d4b52] via-[#1e1b4b] to-[#4a1942] px-4 py-3.5 text-white shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-white/15 text-teal-200 backdrop-blur-sm">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold leading-tight text-white">
                {wrappedStatus.periodTitle.trim()
                  ? `${wrappedStatus.periodTitle.trim()} — итоги готовы!`
                  : "Ваши итоги семестра готовы!"}
              </div>
              <div className="mt-0.5 text-xs text-white/80">
                Откройте персональную историю CTF Wrapped: статистика, архетип и постер.
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-sm bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors group-hover:bg-white/25 sm:self-center">
            <span>Открыть итоги</span>
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </Link>
      )}

      {/* 1. Прогресс и цель до следующей оценки */}
      <Card>
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary">
                <Target className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <h2 className="m-0 text-base font-semibold text-foreground">
                  Прогресс и цель до следующей оценки
                </h2>
                <p className="m-0 text-sm text-muted-foreground tabular-nums">
                  {isPreviewActive && whatIfResult.cumulativeGrade === null && whatIfContext?.examScore === null
                    ? `Недопуск: отметьте зачёт всех ${labsTotal} ЛР, чтобы увидеть накопительную оценку.`
                    : displayedGrade === null
                      ? "Оценка появится после подтверждения привязки и зачёта лабораторных работ."
                      : displayedNextGrade !== null && displayedPointsToNext !== null
                        ? displayedPointsToNext > 0
                          ? `До оценки «${displayedNextGrade}» не хватает ${formatPoints(displayedPointsToNext)}`
                          : displayedNextGrade === 5
                            ? "Баллов достаточно для «5», нужно также ЛР ≥ 60% и КТ ≥ 60%"
                            : `Порог для оценки «${displayedNextGrade}» набран`
                        : "Достигнута максимальная оценка — отличная работа!"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isPreviewActive && <Badge tone="info">Прогноз</Badge>}
              {displayedGrade !== null ? (
                <Badge tone={displayedGrade >= 4 ? "success" : displayedGrade === 3 ? "warning" : "danger"}>
                  {isPreviewActive ? `Прогноз оценки: ${displayedGrade}` : `Текущая оценка: ${displayedGrade}`}
                </Badge>
              ) : isPreviewActive ? (
                <Badge tone="danger">Прогноз: недопуск</Badge>
              ) : null}
              {canUseCalculator && (
                <Button
                  type="button"
                  variant={isCalculatorOpen ? "primary" : "secondary"}
                  size="sm"
                  aria-expanded={isCalculatorOpen}
                  onClick={handleToggleCalculator}
                >
                  <Calculator className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Калькулятор «Что если?»</span>
                </Button>
              )}
              <Link
                to="/participant/rating"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                <span>Ведомость</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground tabular-nums">
              <span>Итоговый рейтинг (S)</span>
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <span>{formatScore(displayedTotalScore)} / 100 баллов</span>
                {isPreviewActive && Math.abs(scoreDelta) > 0 && (
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      scoreDelta > 0 ? "text-success" : "text-danger",
                    )}
                  >
                    ({scoreDelta > 0 ? "+" : ""}
                    {formatScore(scoreDelta)})
                  </span>
                )}
              </span>
            </div>
            <div
              className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={Math.round(progressPercent)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Итоговый рейтинг"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
              {gradeTargets.map((target) => {
                if (target.threshold <= 0 || target.threshold >= 100) {
                  return null;
                }
                return (
                  <span
                    key={target.grade}
                    aria-hidden="true"
                    title={`Оценка «${target.grade}» — от ${formatPoints(target.threshold)}`}
                    className="pointer-events-none absolute top-0 h-full w-px bg-foreground/30"
                    style={{ left: `${target.threshold}%` }}
                  />
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {gradeTargets.map((target) => {
              const isNextTarget = displayedGrade !== null && displayedNextGrade === target.grade;
              return (
                <div
                  key={target.grade}
                  className={cn(
                    "rounded-sm border px-3.5 py-2.5 transition-colors",
                    target.achieved
                      ? "border-success/30 bg-success/[0.08]"
                      : isNextTarget
                        ? "border-primary/40 bg-primary/[0.06]"
                        : "border-border bg-surface",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      Оценка «{target.grade}»
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      от {formatScore(target.threshold)} б.
                    </span>
                  </div>
                  <div
                    className={cn(
                      "mt-1 text-xs font-medium tabular-nums",
                      target.achieved
                        ? "text-success"
                        : isNextTarget
                          ? "text-primary"
                          : "text-muted-foreground",
                    )}
                  >
                    {target.achieved
                      ? "Достигнута"
                      : target.pointsRemaining > 0
                        ? `Не хватает ${formatPoints(target.pointsRemaining)}`
                        : target.grade === 5
                          ? "Нужно ЛР ≥ 60% и КТ ≥ 60%"
                          : "Порог набран"}
                  </div>
                  {!target.achieved && target.grade === 5 && target.pointsRemaining > 0 && (
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      Также нужно: ЛР ≥ 60% и КТ ≥ 60%
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canUseCalculator &&
            isCalculatorOpen &&
            activeWhatIfInput &&
            initialWhatIfInput &&
            whatIfContext &&
            whatIfResult && (
              <WhatIfCalculator
                input={activeWhatIfInput}
                initialInput={initialWhatIfInput}
                context={whatIfContext}
                result={whatIfResult}
                actualCtfScore={data.ctfScore}
                onChange={setWhatIfInput}
                onReset={() => setWhatIfInput(initialWhatIfInput)}
              />
            )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <div className="text-xs text-muted-foreground">Лабораторные</div>
              <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                {formatScore(data.labScore)}
                <span className="text-sm font-medium text-muted-foreground">
                  {" "}
                  / {formatScore(data.labMax)}
                </span>
              </div>
            </div>
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <div className="text-xs text-muted-foreground">Контрольные точки (КТ)</div>
              <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                {formatScore(data.ktScore)}
              </div>
            </div>
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <div className="text-xs text-muted-foreground">CTF-баллы</div>
              <div className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                {data.ctfScore}
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 2. Активные и ближайшие CTF-соревнования */}
        <Card>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="m-0 text-base font-semibold text-foreground">
                  CTF-соревнования
                </h2>
              </div>
              <Link
                to="/participant/ctf"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>Все задания</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {data.activeCompetitions.length === 0 && data.upcomingCompetitions.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                Сейчас нет активных или запланированных соревнований.
              </p>
            ) : (
              <div className="space-y-3">
                {data.activeCompetitions.map((comp) => (
                  <div
                    key={comp.id}
                    className="flex flex-col gap-2 rounded-sm border border-border bg-muted p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-foreground">{comp.title}</span>
                        <Badge tone="success">Активно</Badge>
                        {comp.testMode && <Badge tone="neutral">Тестовое</Badge>}
                        {comp.accessLocked && <Badge tone="warning">Требуется тест</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        {comp.accessLocked ? (
                          <span>Доступ к задачам откроется после прохождения теста</span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                            Решено {comp.solvedCount} из {comp.totalTasks}
                          </span>
                        )}
                        {comp.endsAt && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            до {formatDateTime(comp.endsAt)}
                          </span>
                        )}
                      </div>
                    </div>
                    <Link
                      to={`/participant/ctf?ctf=${encodeURIComponent(comp.id)}`}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                    >
                      <span>Открыть</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}

                {data.upcomingCompetitions.map((comp) => (
                  <div
                    key={comp.id}
                    className="flex flex-col gap-2 rounded-sm border border-dashed border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-foreground">{comp.title}</span>
                        <Badge tone="info">Скоро</Badge>
                        {comp.testMode && <Badge tone="neutral">Тестовое</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Старт: {formatDateTime(comp.startsAt)}
                      </div>
                    </div>
                    <Link
                      to={`/participant/competitions/${encodeURIComponent(comp.id)}`}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>Подробнее</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* 3. Доступные тесты / КТ */}
        <Card>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="m-0 text-base font-semibold text-foreground">
                  Доступные тесты и КТ
                </h2>
              </div>
              <Link
                to="/participant/test"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>Все тесты</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {data.availableTests.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                Все опубликованные тесты уже пройдены или пока не открыты.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.availableTests.map((test) => (
                  <div
                    key={test.id}
                    className="flex flex-col gap-2 rounded-sm border border-border bg-muted p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-foreground">{test.title}</span>
                        {test.inProgress && <Badge tone="info">В процессе</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>Осталось попыток: {test.remainingAttempts}</span>
                        {test.timeLimitMinutes ? <span>{test.timeLimitMinutes} мин</span> : null}
                        {test.endsAt && <span>до {formatDateTime(test.endsAt)}</span>}
                      </div>
                    </div>
                    <Link
                      to={`/participant/test/${encodeURIComponent(test.id)}`}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-sm bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                    >
                      <span>{test.inProgress ? "Продолжить" : "Начать"}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* 4. Лабораторные работы */}
        <Card>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="m-0 text-base font-semibold text-foreground">
                  Лабораторные работы
                </h2>
              </div>
              <Link
                to="/participant/rating?tab=labs"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>Перейти</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-foreground tabular-nums">
                  Зачтено {data.labsSummary.completedCount} из {data.labsSummary.totalCount}
                </span>
                {data.labsSummary.pendingCount > 0 ? (
                  <Badge tone="warning">
                    Ожидает подтверждения: {data.labsSummary.pendingCount}
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">Нет ожидающих работ</span>
                )}
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={Math.round(labsPercent)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Прогресс лабораторных работ"
              >
                <div
                  className="h-full rounded-full bg-success transition-all duration-300"
                  style={{ width: `${labsPercent}%` }}
                />
              </div>
              <p className="m-0 text-xs text-muted-foreground tabular-nums">
                Набрано баллов: {formatScore(data.labScore)} из {formatScore(data.labMax)}
              </p>
            </div>
          </div>
        </Card>

        {/* 5. Последние учебные материалы */}
        <Card>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="m-0 text-base font-semibold text-foreground">
                  Последние материалы
                </h2>
              </div>
              <Link
                to="/participant/materials"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>Все материалы</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {data.recentMaterials.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                Опубликованных материалов пока нет.
              </p>
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {data.recentMaterials.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/participant/materials"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-sm transition-colors hover:bg-surface-hover"
                    >
                      <span className="min-w-0 truncate font-medium text-foreground">
                        {item.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="neutral">{item.categoryName}</Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
