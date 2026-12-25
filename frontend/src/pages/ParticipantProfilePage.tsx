import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CalendarCheck,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  FlaskConical,
  RefreshCw,
  Target,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Badge, type BadgeProps } from "@/shared/ui/Badge/Badge";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { useAuthStore } from "@/features/auth/model/authStore";
import { leaderboardApi, type LeaderboardRow } from "@/shared/api/services/leaderboard";
import { attemptsApi, type AttemptHistoryEntry } from "@/shared/api/services/attempts";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import { DEFAULT_CTF_NORM } from "@/shared/api/services/gradingSettings";
import { attendanceApi } from "@/shared/api/services/attendance";
import type { StudentAttendanceRow, AttendanceStatus } from "@/shared/types/attendance";
import { Loader } from "@/shared/ui/Loader/Loader";
import { cn } from "@/shared/lib/cn";
import { useToastStore } from "@/entities/notification/model/toastStore";
import "./pages.css";

const ATTENDANCE_LABELS: Record<
  AttendanceStatus,
  { text: string; textClass: string; cellClass: string }
> = {
  PRESENT: {
    text: "П",
    textClass: "text-success",
    cellClass: "border-emerald-500/25 bg-emerald-500/[0.12] text-success",
  },
  ABSENT: {
    text: "Н",
    textClass: "text-danger",
    cellClass: "border-red-500/25 bg-red-500/[0.12] text-danger",
  },
  EXCUSED: {
    text: "У",
    textClass: "text-warning",
    cellClass: "border-amber-500/30 bg-amber-500/[0.14] text-warning",
  },
};

const STUDENT_STATUS_META: Record<
  string,
  {
    label: string;
    tone: NonNullable<BadgeProps["tone"]>;
    textClass: string;
    bannerClass?: string;
    bannerText?: string;
  }
> = {
  active: {
    label: "Активна",
    tone: "success",
    textClass: "text-success",
  },
  pending_binding_verification: {
    label: "Ожидает подтверждения привязки",
    tone: "warning",
    textClass: "text-warning",
    bannerClass: "border-amber-500/30 bg-amber-500/[0.12] text-warning",
    bannerText:
      "Ваша учётная запись ожидает подтверждения привязки к шифру студента преподавателем или администратором. До подтверждения запуск тестов и отправка флагов CTF временно недоступны.",
  },
  blocked: {
    label: "Заблокирована",
    tone: "danger",
    textClass: "text-danger",
    bannerClass: "border-red-500/30 bg-red-500/[0.12] text-danger",
    bannerText:
      "Учётная запись заблокирована. Обратитесь к преподавателю или администратору курса.",
  },
  disqualified: {
    label: "Дисквалифицирована",
    tone: "danger",
    textClass: "text-danger",
    bannerClass: "border-red-500/30 bg-red-500/[0.12] text-danger",
    bannerText:
      "Учётная запись дисквалифицирована. Итоговые баллы обнулены до решения преподавателя.",
  },
  out_of_rating: {
    label: "Вне рейтинга",
    tone: "neutral",
    textClass: "text-muted-foreground",
  },
};

interface ProfileLoadErrors {
  history?: string;
  leaderboard?: string;
  gradebook?: string;
  attendance?: string;
}

const getErrorMessage = (reason: unknown, fallback: string): string =>
  reason instanceof Error && reason.message.trim() ? reason.message : fallback;

export const ParticipantProfilePage = () => {
  const { currentUser } = useAuthStore();
  const { push } = useToastStore();
  const [history, setHistory] = useState<AttemptHistoryEntry[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [myGradebook, setMyGradebook] = useState<GradebookRowDto | null>(null);
  const [myAttendance, setMyAttendance] = useState<StudentAttendanceRow | null>(null);
  const [loadErrors, setLoadErrors] = useState<ProfileLoadErrors>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isTokenCopied, setIsTokenCopied] = useState(false);
  const isMountedRef = useRef(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    setLoadErrors({});

    const [histRes, lbRes, gbRes, attRes] = await Promise.allSettled([
      attemptsApi.getHistory(),
      leaderboardApi.getAll(),
      gradebookApi.getMyGradebookRow(),
      attendanceApi.getMyAttendance(),
    ]);

    if (!isMountedRef.current) return;

    const nextErrors: ProfileLoadErrors = {};

    if (histRes.status === "fulfilled") {
      setHistory(histRes.value);
    } else {
      setHistory([]);
      nextErrors.history = getErrorMessage(histRes.reason, "Не удалось загрузить историю сабмитов");
    }

    if (lbRes.status === "fulfilled") {
      setLeaderboard(lbRes.value);
    } else {
      setLeaderboard([]);
      nextErrors.leaderboard = getErrorMessage(lbRes.reason, "Не удалось загрузить рейтинг");
    }

    if (gbRes.status === "fulfilled") {
      setMyGradebook(gbRes.value);
    } else {
      setMyGradebook(null);
      nextErrors.gradebook = getErrorMessage(gbRes.reason, "Не удалось загрузить ведомость");
    }

    if (attRes.status === "fulfilled") {
      setMyAttendance(attRes.value);
    } else {
      setMyAttendance(null);
      nextErrors.attendance = getErrorMessage(attRes.reason, "Не удалось загрузить посещаемость");
    }

    setLoadErrors(nextErrors);
    setIsLoading(false);

    if (Object.keys(nextErrors).length > 0) {
      push({
        title:
          Object.keys(nextErrors).length === 4
            ? "Не удалось загрузить данные профиля"
            : "Часть данных профиля не удалось загрузить",
        variant: "error",
      });
    }
  }, [push]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setIsTokenCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setIsTokenCopied(false);
        }
      }, 2000);
      push({
        title: "Токен скопирован в буфер обмена",
        variant: "success",
      });
    } catch {
      push({
        title: "Не удалось скопировать токен",
        variant: "error",
      });
    }
  };

  if (isLoading) return <Loader label="Загрузка профиля..." />;

  const failedSectionsCount = Object.keys(loadErrors).length;
  const allRequestsFailed = failedSectionsCount === 4;

  if (allRequestsFailed) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Профиль студента и успеваемость"
          subtitle="Не удалось получить данные профиля с сервера."
        />
        <Card>
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 text-sm font-medium text-danger" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {loadErrors.gradebook ??
                  loadErrors.history ??
                  "Произошла ошибка при загрузке данных профиля."}
              </span>
            </div>
            <div>
              <Button type="button" variant="secondary" onClick={() => void loadProfile()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Повторить</span>
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const myLbEntry = currentUser
    ? leaderboard.find(
        (r) =>
          r.participant === currentUser.username ||
          r.participant === currentUser.email ||
          r.participant === currentUser.fullName ||
          r.participant === currentUser.id
      )
    : undefined;

  const ctfScore = myGradebook?.ctfScore ?? myLbEntry?.score ?? 0;
  const totalLab = myGradebook?.totalLab ?? 0;
  const lPercent = myGradebook?.lPercent ?? myLbEntry?.lPercent ?? 0;
  const totalKt = myGradebook?.totalKt ?? 0;
  const maxTotalKt = myGradebook?.maxTotalKt ?? 100;
  const kPercent = myGradebook?.kPercent ?? myLbEntry?.kPercent ?? 0;
  const cPercent = myGradebook?.cPercent ?? myLbEntry?.cPercent ?? 0;
  const ctfNorm = myGradebook?.ctfNorm ?? DEFAULT_CTF_NORM;
  const ctfCoeff = myGradebook?.ctfCoeff ?? Math.min(ctfScore / ctfNorm, 1);
  const totalPoints = myGradebook?.totalPoints ?? totalLab + totalKt;
  const maxTotalPoints = myGradebook?.maxTotalPoints ?? 143 + maxTotalKt;
  const sScore = myGradebook?.sScore ?? myLbEntry?.sScore ?? 0;
  const isEligible = myGradebook?.isEligible ?? myLbEntry?.isEligible ?? false;
  const acceptedLabs = myGradebook?.acceptedLabsCount ?? 0;
  const grade = myGradebook?.grade ?? myLbEntry?.recommendedGrade ?? 2;
  const rawStatus = (
    myGradebook?.status ??
    (currentUser?.status === "pending_verification"
      ? "pending_binding_verification"
      : currentUser?.status ?? "")
  ).toLowerCase();
  const statusMeta = STUDENT_STATUS_META[rawStatus] ?? {
    label: myGradebook?.status ? myGradebook.status : "—",
    tone: "neutral" as const,
    textClass: "text-foreground",
  };

  const markedLecturesCount = Object.values(myAttendance?.lectures ?? {}).filter(Boolean).length;
  const markedPracticesCount = Object.values(myAttendance?.practices ?? {}).filter(Boolean).length;
  const markedTotalCount = markedLecturesCount + markedPracticesCount;
  const attendedTotalCount =
    (myAttendance?.lecturesPresentCount ?? 0) + (myAttendance?.practicesPresentCount ?? 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Профиль студента и успеваемость"
        subtitle={`Сводка баллов по регламенту курса: Лабораторные (143 б.), Контрольные точки (КТ 1–4), CTF (${ctfNorm} б.), Успеваемость S% и Посещаемость.`}
        actions={<Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>}
      />

      {failedSectionsCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <strong className="block">Не все разделы профиля удалось загрузить.</strong>
              <span className="block text-xs opacity-90">
                {Object.values(loadErrors).join(" · ")}
              </span>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="shrink-0"
            onClick={() => void loadProfile()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Повторить</span>
          </Button>
        </div>
      )}

      {statusMeta.bannerText && (
        <div
          role="alert"
          className={cn(
            "flex items-start gap-3 rounded-md border px-4 py-3 text-sm leading-relaxed",
            statusMeta.bannerClass,
          )}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <strong>Статус учётной записи: {statusMeta.label}.</strong> {statusMeta.bannerText}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Оценка и успеваемость S%
              </p>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">{grade}</span>
                <span className="text-sm font-medium text-muted-foreground">
                  ({sScore.toFixed(2)}%)
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {isEligible ? "Допуск к аттестации получен" : "Требуется зачёт 8/8 ЛР"}
              </p>
              {myGradebook?.examScore != null && (
                <p className="text-xs text-muted-foreground tabular-nums">
                  Накопительная: {myGradebook.cumulativeGrade ?? grade} · Экзамен:{" "}
                  {myGradebook.examScore}
                </p>
              )}
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Лабораторные (ЛР 1–8)
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {totalLab.toFixed(2)}
                </span>
                <span className="text-sm text-muted-foreground">/ 143.00</span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {lPercent.toFixed(2)}% · зачтено {acceptedLabs}/8
              </p>
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Контрольные точки (КТ 1–4)
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {totalKt.toFixed(2)}
                </span>
                <span className="text-sm text-muted-foreground">/ {maxTotalKt.toFixed(2)}</span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {kPercent.toFixed(2)}% от максимума
              </p>
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <Target className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Итог баллов (ЛР + КТ)
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {totalPoints.toFixed(2)}
                </span>
                <span className="text-sm text-muted-foreground">/ {maxTotalPoints.toFixed(2)}</span>
              </div>
              <p className="text-xs text-muted-foreground">Суммарный результат по ведомости</p>
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Практикум CTF
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {ctfScore}
                </span>
                <span className="text-sm text-muted-foreground">/ {ctfNorm}</span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                коэфф. {ctfCoeff.toFixed(2)} · {cPercent.toFixed(2)}%
              </p>
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Посещаемость
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {loadErrors.attendance
                    ? "Ошибка"
                    : myAttendance
                      ? `${myAttendance.attendancePercent.toFixed(1)}%`
                      : "—"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {loadErrors.attendance
                  ? "Не удалось загрузить посещаемость"
                  : myAttendance
                    ? `${attendedTotalCount}/${markedTotalCount} отм. · ${attendedTotalCount}/16 всего`
                    : "Нет записей журнала"}
              </p>
            </div>
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-foreground">
              Личные данные и итоговая оценка
            </h3>
            <dl className="divide-y divide-border">
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">ФИО / Ник</dt>
                <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                  {myGradebook?.fullName || currentUser?.fullName || currentUser?.email}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Статус учётной записи</dt>
                <dd className={cn("min-w-0 text-sm font-semibold sm:text-right", statusMeta.textClass)}>
                  {statusMeta.label}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Учебная группа</dt>
                <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                  {myGradebook?.groupName || myLbEntry?.group || "—"}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Пара (подгруппа)</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {myGradebook?.pairNumber ?? "Индивидуально"}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Лабораторные (Общее ЛР)</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {totalLab.toFixed(2)} / 143.00 ({lPercent.toFixed(2)}%, зачтено {acceptedLabs}/8)
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">
                  Контрольные точки (Общее КТ)
                </dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {totalKt.toFixed(2)} / {maxTotalKt.toFixed(2)} ({kPercent.toFixed(2)}%)
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Итог баллов (ЛР + КТ)</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {totalPoints.toFixed(2)} / {maxTotalPoints.toFixed(2)}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Практикум CTF</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {ctfScore} / {ctfNorm} (коэфф. {ctfCoeff.toFixed(2)}, {cPercent.toFixed(2)}%)
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Токен</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                  <span className="break-all font-mono text-sm font-semibold text-foreground sm:text-right">
                    {myGradebook?.token || "—"}
                  </span>
                  {myGradebook?.token && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (myGradebook.token) {
                          void handleCopyToken(myGradebook.token);
                        }
                      }}
                    >
                      {isTokenCopied ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{isTokenCopied ? "Скопировано" : "Скопировать"}</span>
                    </Button>
                  )}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">
                  Итоговая успеваемость (S%)
                </dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {sScore.toFixed(2)}%
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">
                  Допуск к аттестации (8/8 ЛР)
                </dt>
                <dd
                  className={cn(
                    "min-w-0 text-sm font-semibold sm:text-right",
                    isEligible ? "text-success" : "text-danger",
                  )}
                >
                  {isEligible
                    ? acceptedLabs >= 8
                      ? "Допущен (8/8 ЛР зачтены)"
                      : `Допущен вручную (зачтено ${acceptedLabs}/8 ЛР)`
                    : acceptedLabs === 0 && totalLab > 0
                    ? "Нет допуска (0/8 ЛР — зачёт по работам не подтверждён)"
                    : `Нет допуска (${acceptedLabs}/8 ЛР)`}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Оценка по курсу</dt>
                <dd className="min-w-0 text-lg font-bold text-foreground tabular-nums sm:text-right">
                  {grade}
                  {!isEligible && (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      (не зачтены все 8 обязательных ЛР)
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </Card>

        <Card>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-foreground">История сабмитов CTF</h3>
              {history.length > 0 && <Badge tone="neutral">{history.length}</Badge>}
            </div>
            {loadErrors.history ? (
              <div className="space-y-3 rounded-sm border border-danger/30 bg-danger/10 p-3.5">
                <p className="text-sm text-danger">{loadErrors.history}</p>
                <Button type="button" size="sm" variant="secondary" onClick={() => void loadProfile()}>
                  Повторить
                </Button>
              </div>
            ) : history.length > 0 ? (
              <ul className="max-h-[360px] divide-y divide-border overflow-y-auto pr-1">
                {history.map((item) => (
                  <li
                    key={item.attemptId}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold text-foreground">
                        {item.challengeTitle}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {new Date(item.submittedAt).toLocaleString("ru-RU")}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {item.correct ? (
                        <Badge tone="success" className="tabular-nums">
                          +{item.earnedPoints}
                        </Badge>
                      ) : (
                        <Badge tone="danger">Неверно</Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Нет отправленных флагов или решений.</p>
            )}
          </div>
        </Card>
      </div>

      {loadErrors.gradebook && !myGradebook && (
        <Card>
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-foreground">
              Детализация по ведомости (ЛР 1–8 и КТ 1–4)
            </h3>
            <p className="text-sm text-danger">{loadErrors.gradebook}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => void loadProfile()}>
              Повторить
            </Button>
          </div>
        </Card>
      )}

      {myGradebook && (
        <Card>
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-foreground">
              Детализация по ведомости (ЛР 1–8 и КТ 1–4)
            </h3>

            {/* Mobile & small tablet progress cards */}
            <div className="space-y-4 md:hidden">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Лабораторные работы (1–8)
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                    const cell = myGradebook.labs?.[n];
                    return (
                      <div
                        key={`lab-card-${n}`}
                        className="rounded-sm border border-border bg-muted p-3"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-muted-foreground">
                            ЛР {n}
                          </span>
                          {cell?.accepted && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                          {(cell?.score ?? 0).toFixed(2)}
                        </div>
                        <div
                          className={cn(
                            "mt-0.5 text-xs tabular-nums",
                            cell?.accepted ? "font-medium text-success" : "text-muted-foreground",
                          )}
                        >
                          {cell?.accepted ? "Зачтено" : `из ${cell?.maxScore ?? 0}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Контрольные точки (1–4)
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "КТ 1", val: myGradebook.kt1 },
                    { label: "КТ 2", val: myGradebook.kt2 },
                    { label: "КТ 3", val: myGradebook.kt3 },
                    { label: "КТ 4", val: myGradebook.kt4 },
                  ].map((kt) => (
                    <div
                      key={kt.label}
                      className="rounded-sm border border-border bg-muted p-3"
                    >
                      <div className="text-xs font-semibold text-muted-foreground">{kt.label}</div>
                      <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                        {kt.val.toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                  <span className="text-xs font-medium text-muted-foreground">Общее ЛР</span>
                  <strong className="text-sm font-bold text-foreground tabular-nums">
                    {myGradebook.totalLab.toFixed(2)}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                  <span className="text-xs font-medium text-muted-foreground">Общее КТ</span>
                  <strong className="text-sm font-bold text-foreground tabular-nums">
                    {myGradebook.totalKt.toFixed(2)}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                  <span className="text-xs font-medium text-muted-foreground">Итог баллов</span>
                  <strong className="text-sm font-bold text-primary tabular-nums">
                    {myGradebook.totalPoints.toFixed(2)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Desktop table */}
            <div className="hidden max-w-full overflow-x-auto rounded-sm border border-border md:block">
              <table className="w-full border-collapse text-center text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-border bg-muted text-xs font-semibold text-muted-foreground">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <th key={`l-${n}`} className="whitespace-nowrap px-2.5 py-2.5">
                        ЛР {n}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-foreground">Общее ЛР</th>
                    {[1, 2, 3, 4].map((n) => (
                      <th key={`k-${n}`} className="whitespace-nowrap px-2.5 py-2.5">
                        КТ {n}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-foreground">Общее КТ</th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-foreground">Итог баллов</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                      const cell = myGradebook.labs?.[n];
                      return (
                        <td key={`lv-${n}`} className="px-2.5 py-3 align-top">
                          <div className="font-medium text-foreground">
                            {(cell?.score ?? 0).toFixed(2)}
                          </div>
                          <small
                            className={cn(
                              "block text-xs",
                              cell?.accepted ? "text-success" : "text-muted-foreground",
                            )}
                          >
                            {cell?.accepted ? "Зачтено" : `из ${cell?.maxScore ?? 0}`}
                          </small>
                        </td>
                      );
                    })}
                    <td className="px-2.5 py-3 font-bold text-foreground">
                      {myGradebook.totalLab.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-3 text-foreground">{myGradebook.kt1.toFixed(2)}</td>
                    <td className="px-2.5 py-3 text-foreground">{myGradebook.kt2.toFixed(2)}</td>
                    <td className="px-2.5 py-3 text-foreground">{myGradebook.kt3.toFixed(2)}</td>
                    <td className="px-2.5 py-3 text-foreground">{myGradebook.kt4.toFixed(2)}</td>
                    <td className="px-2.5 py-3 font-bold text-foreground">
                      {myGradebook.totalKt.toFixed(2)}
                    </td>
                    <td className="px-2.5 py-3 font-bold text-primary">
                      {myGradebook.totalPoints.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {loadErrors.attendance && !myAttendance && (
        <Card>
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-foreground">
              Моя посещаемость лекций и практик
            </h3>
            <p className="text-sm text-danger">{loadErrors.attendance}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => void loadProfile()}>
              Повторить
            </Button>
          </div>
        </Card>
      )}

      {myAttendance && (
        <Card>
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground tabular-nums">
                {`Моя посещаемость лекций и практик — ${myAttendance.attendancePercent.toFixed(1)}% от отмеченных (${attendedTotalCount}/${markedTotalCount} отм., всего по курсу: ${attendedTotalCount}/16 — лекций: ${myAttendance.lecturesPresentCount}/8, практик: ${myAttendance.practicesPresentCount}/8)`}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums sm:text-sm">
                Знаменатель процента — число проведённых (отмеченных в журнале) занятий ({markedTotalCount} из 16 по плану курса; присутствий: {attendedTotalCount}, уважительных пропусков: {myAttendance.excusedCount}).
              </p>
            </div>

            <div
              aria-label="Расшифровка отметок посещаемости"
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-sm border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-bold text-success">П</strong>
                <span>— присутствовал</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-bold text-danger">Н</strong>
                <span>— отсутствовал</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-bold text-warning">У</strong>
                <span>— уважительная причина</span>
              </span>
            </div>

            {/* Mobile & small tablet attendance cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {[
                {
                  key: "lec",
                  title: "Лекции (1–8)",
                  presentCount: myAttendance.lecturesPresentCount,
                  map: myAttendance.lectures,
                },
                {
                  key: "prac",
                  title: "Практики (1–8)",
                  presentCount: myAttendance.practicesPresentCount,
                  map: myAttendance.practices,
                },
              ].map((group) => (
                <div
                  key={group.key}
                  className="space-y-2.5 rounded-sm border border-border bg-muted p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{group.title}</span>
                    <Badge tone="neutral" className="tabular-nums">
                      {group.presentCount} / 8
                    </Badge>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => {
                      const st = group.map?.[String(c)];
                      const info = st ? ATTENDANCE_LABELS[st] : null;
                      return (
                        <div
                          key={`${group.key}-m-${c}`}
                          className={cn(
                            "flex flex-col items-center justify-center rounded-sm border px-2 py-1.5 text-center",
                            info
                              ? info.cellClass
                              : "border-border bg-surface text-muted-foreground",
                          )}
                        >
                          <span className="text-[11px] font-medium opacity-80">Зан. {c}</span>
                          <span className="text-sm font-bold">{info ? info.text : "—"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden max-w-full overflow-x-auto rounded-sm border border-border md:block">
              <table className="w-full border-collapse text-center text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-border bg-muted text-xs font-semibold text-muted-foreground">
                    <th className="px-3 py-2.5 text-left">Вид занятия</th>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => (
                      <th key={c} className="whitespace-nowrap px-2.5 py-2.5">
                        Занятие {c}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-3 py-2.5 text-foreground">Присутствовал</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="px-3 py-2.5 text-left font-semibold text-foreground">
                      Лекции (1–8)
                    </td>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => {
                      const st = myAttendance.lectures?.[String(c)];
                      const info = st ? ATTENDANCE_LABELS[st] : null;
                      return (
                        <td
                          key={`lec-${c}`}
                          className={cn(
                            "px-2.5 py-2.5 font-bold",
                            info ? info.textClass : "text-muted-foreground",
                          )}
                        >
                          {info ? info.text : "—"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 font-bold text-foreground">
                      {myAttendance.lecturesPresentCount} / 8
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 text-left font-semibold text-foreground">
                      Практики (1–8)
                    </td>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => {
                      const st = myAttendance.practices?.[String(c)];
                      const info = st ? ATTENDANCE_LABELS[st] : null;
                      return (
                        <td
                          key={`prac-${c}`}
                          className={cn(
                            "px-2.5 py-2.5 font-bold",
                            info ? info.textClass : "text-muted-foreground",
                          )}
                        >
                          {info ? info.text : "—"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 font-bold text-foreground">
                      {myAttendance.practicesPresentCount} / 8
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
