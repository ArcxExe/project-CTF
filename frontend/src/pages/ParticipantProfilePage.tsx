import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CalendarCheck,
  CheckCircle2,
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
import { StudentSubmissionHistoryCard } from "@/features/attempts/ui/StudentSubmissionHistoryCard";
import { StudentTelegramCard } from "@/features/notifications/StudentTelegramCard";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import { DEFAULT_CTF_NORM } from "@/shared/api/services/gradingSettings";
import { studentDashboardApi, type StudentDashboardResponse } from "@/shared/api/services/studentDashboard";
import { attendanceApi } from "@/shared/api/services/attendance";
import {
  buildCycleRange,
  DEFAULT_ATTENDANCE_COUNT,
  type StudentAttendanceRow,
  type AttendanceStatus,
} from "@/shared/types/attendance";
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
  SELF_MARKED: {
    text: "О",
    textClass: "text-blue-600 dark:text-blue-400",
    cellClass: "border-blue-500/35 bg-blue-500/[0.14] text-blue-600 dark:text-blue-400",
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

const getKtSlotScore = (row: GradebookRowDto, slot: number): number => {
  if (row.ktScores && row.ktScores[slot] != null) return row.ktScores[slot];
  if (slot === 1) return row.kt1 ?? 0;
  if (slot === 2) return row.kt2 ?? 0;
  if (slot === 3) return row.kt3 ?? 0;
  if (slot === 4) return row.kt4 ?? 0;
  return 0;
};

export const ParticipantProfilePage = () => {
  const { currentUser } = useAuthStore();
  const { push } = useToastStore();
  const [history, setHistory] = useState<AttemptHistoryEntry[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [myGradebook, setMyGradebook] = useState<GradebookRowDto | null>(null);
  const [myAttendance, setMyAttendance] = useState<StudentAttendanceRow | null>(null);
  const [dashboard, setDashboard] = useState<StudentDashboardResponse | null>(null);
  const [loadErrors, setLoadErrors] = useState<ProfileLoadErrors>({});
  const [isLoading, setIsLoading] = useState(true);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    setLoadErrors({});

    const [histRes, lbRes, gbRes, attRes, dashRes] = await Promise.allSettled([
      attemptsApi.getHistory(),
      leaderboardApi.getAll(),
      gradebookApi.getMyGradebookRow(),
      attendanceApi.getMyAttendance(),
      studentDashboardApi.getDashboard(),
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

    if (dashRes.status === "fulfilled") {
      setDashboard(dashRes.value);
    } else {
      setDashboard(null);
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
  const labCells = Object.values(myGradebook?.labs ?? {});
  const summedLabMax = labCells.reduce((acc, cell) => acc + (cell?.maxScore ?? 0), 0);
  const derivedLabMaxFromTotal =
    myGradebook?.maxTotalPoints != null && myGradebook?.maxTotalKt != null
      ? Math.max(0, myGradebook.maxTotalPoints - myGradebook.maxTotalKt)
      : 0;
  const maxLabScore =
    myGradebook?.maxLabScore != null && myGradebook.maxLabScore > 0
      ? myGradebook.maxLabScore
      : dashboard?.labMax != null && dashboard.labMax > 0
        ? dashboard.labMax
        : summedLabMax > 0
          ? summedLabMax
          : derivedLabMaxFromTotal > 0
            ? derivedLabMaxFromTotal
            : 143;
  const totalLabsCount =
    myGradebook?.labsCount != null && myGradebook.labsCount > 0
      ? myGradebook.labsCount
      : dashboard?.labsSummary?.totalCount != null && dashboard.labsSummary.totalCount > 0
        ? dashboard.labsSummary.totalCount
        : labCells.length > 0
          ? labCells.length
          : 8;
  const totalKtCount =
    myGradebook?.ktCount != null && myGradebook.ktCount > 0 ? myGradebook.ktCount : 4;
  const labNumbers = Array.from({ length: totalLabsCount }, (_, i) => i + 1);
  const ktNumbers = Array.from({ length: totalKtCount }, (_, i) => i + 1);
  const labRangeLabel = totalLabsCount === 1 ? "ЛР 1" : `ЛР 1–${totalLabsCount}`;
  const ktRangeLabel = totalKtCount === 1 ? "КТ 1" : `КТ 1–${totalKtCount}`;
  const maxTotalPoints = myGradebook?.maxTotalPoints ?? maxLabScore + maxTotalKt;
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

  const lecturesCount =
    myAttendance?.lecturesCount && myAttendance.lecturesCount > 0
      ? myAttendance.lecturesCount
      : DEFAULT_ATTENDANCE_COUNT;
  const practicesCount =
    myAttendance?.practicesCount && myAttendance.practicesCount > 0
      ? myAttendance.practicesCount
      : DEFAULT_ATTENDANCE_COUNT;
  const totalCourseSessions = lecturesCount + practicesCount;
  const lectureCycles = buildCycleRange(lecturesCount);
  const practiceCycles = buildCycleRange(practicesCount);

  const markedLecturesCount = Object.values(myAttendance?.lectures ?? {}).filter(
    (s) => Boolean(s) && s !== "SELF_MARKED",
  ).length;
  const markedPracticesCount = Object.values(myAttendance?.practices ?? {}).filter(
    (s) => Boolean(s) && s !== "SELF_MARKED",
  ).length;
  const markedTotalCount = markedLecturesCount + markedPracticesCount;
  const attendedTotalCount =
    (myAttendance?.lecturesPresentCount ?? 0) + (myAttendance?.practicesPresentCount ?? 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Профиль студента и успеваемость"
        subtitle={`Сводка баллов по регламенту курса: Лабораторные (${maxLabScore.toFixed(0)} б.), Контрольные точки (${ktRangeLabel}), CTF (${ctfNorm} б.), Успеваемость S% и Посещаемость.`}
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
                {isEligible ? "Допуск к аттестации получен" : `Требуется зачёт ${totalLabsCount}/${totalLabsCount} ЛР`}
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
                Лабораторные ({labRangeLabel})
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-3xl font-bold tracking-tight text-foreground">
                  {totalLab.toFixed(2)}
                </span>
                <span className="text-sm text-muted-foreground">/ {maxLabScore.toFixed(2)}</span>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                {lPercent.toFixed(2)}% · зачтено {acceptedLabs}/{totalLabsCount}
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
                Контрольные точки ({ktRangeLabel})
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

      <StudentTelegramCard />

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
                <dt className="shrink-0 text-sm text-muted-foreground">Пара</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {myGradebook?.pairNumber ?? "Индивидуально"}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Лабораторные (Общее ЛР)</dt>
                <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                  {totalLab.toFixed(2)} / {maxLabScore.toFixed(2)} ({lPercent.toFixed(2)}%, зачтено {acceptedLabs}/{totalLabsCount})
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
                  Допуск к аттестации ({totalLabsCount}/{totalLabsCount} ЛР)
                </dt>
                <dd
                  className={cn(
                    "min-w-0 text-sm font-semibold sm:text-right",
                    isEligible ? "text-success" : "text-danger",
                  )}
                >
                  {isEligible
                    ? acceptedLabs >= totalLabsCount
                      ? `Допущен (${totalLabsCount}/${totalLabsCount} ЛР зачтены)`
                      : `Допущен вручную (зачтено ${acceptedLabs}/${totalLabsCount} ЛР)`
                    : acceptedLabs === 0 && totalLab > 0
                    ? `Нет допуска (0/${totalLabsCount} ЛР — зачёт по работам не подтверждён)`
                    : `Нет допуска (${acceptedLabs}/${totalLabsCount} ЛР)`}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-sm text-muted-foreground">Оценка по курсу</dt>
                <dd className="min-w-0 text-lg font-bold text-foreground tabular-nums sm:text-right">
                  {grade}
                  {!isEligible && (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      (не зачтены все {totalLabsCount} обязательных ЛР)
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </Card>

        <StudentSubmissionHistoryCard
          history={history}
          error={loadErrors.history}
          onRetry={() => void loadProfile()}
        />
      </div>

      {loadErrors.gradebook && !myGradebook && (
        <Card>
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-foreground">
              Детализация по ведомости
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
              Детализация по ведомости ({labRangeLabel} и {ktRangeLabel})
            </h3>

            {/* Mobile & small tablet progress cards */}
            <div className="space-y-4 md:hidden">
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Лабораторные работы ({totalLabsCount === 1 ? "1" : `1–${totalLabsCount}`})
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {labNumbers.map((n) => {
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
                  Контрольные точки ({totalKtCount === 1 ? "1" : `1–${totalKtCount}`})
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {ktNumbers.map((n) => (
                    <div
                      key={`kt-card-${n}`}
                      className="rounded-sm border border-border bg-muted p-3"
                    >
                      <div className="text-xs font-semibold text-muted-foreground">КТ {n}</div>
                      <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                        {getKtSlotScore(myGradebook, n).toFixed(2)}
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
                    {labNumbers.map((n) => (
                      <th key={`l-${n}`} className="whitespace-nowrap px-2.5 py-2.5">
                        ЛР {n}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-foreground">Общее ЛР</th>
                    {ktNumbers.map((n) => (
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
                    {labNumbers.map((n) => {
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
                    {ktNumbers.map((n) => (
                      <td key={`kv-${n}`} className="px-2.5 py-3 text-foreground">
                        {getKtSlotScore(myGradebook, n).toFixed(2)}
                      </td>
                    ))}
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
                {`Моя посещаемость лекций и практик — ${myAttendance.attendancePercent.toFixed(1)}% от отмеченных (${attendedTotalCount}/${markedTotalCount} отм., всего по курсу: ${attendedTotalCount}/${totalCourseSessions} — лекций: ${myAttendance.lecturesPresentCount}/${lecturesCount}, практик: ${myAttendance.practicesPresentCount}/${practicesCount})`}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums sm:text-sm">
                Знаменатель процента — число проведённых (отмеченных в журнале) занятий ({markedTotalCount} из {totalCourseSessions} по плану курса; присутствий: {attendedTotalCount}, уважительных пропусков: {myAttendance.excusedCount}).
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
              <span className="inline-flex items-center gap-1.5">
                <strong className="font-bold text-blue-600 dark:text-blue-400">О</strong>
                <span>— самоотметка (ждёт подтверждения)</span>
              </span>
            </div>

            {/* Mobile & small tablet attendance cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {[
                {
                  key: "lec",
                  title: `Лекции (1–${lecturesCount})`,
                  total: lecturesCount,
                  cycles: lectureCycles,
                  presentCount: myAttendance.lecturesPresentCount,
                  map: myAttendance.lectures,
                },
                {
                  key: "prac",
                  title: `Практики (1–${practicesCount})`,
                  total: practicesCount,
                  cycles: practiceCycles,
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
                      {group.presentCount} / {group.total}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {group.cycles.map((c) => {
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
                    {buildCycleRange(Math.max(lecturesCount, practicesCount)).map((c) => (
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
                      Лекции (1–{lecturesCount})
                    </td>
                    {buildCycleRange(Math.max(lecturesCount, practicesCount)).map((c) => {
                      if (c > lecturesCount) {
                        return (
                          <td key={`lec-${c}`} className="px-2.5 py-2.5 text-muted-foreground/40">
                            ·
                          </td>
                        );
                      }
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
                      {myAttendance.lecturesPresentCount} / {lecturesCount}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2.5 text-left font-semibold text-foreground">
                      Практики (1–{practicesCount})
                    </td>
                    {buildCycleRange(Math.max(lecturesCount, practicesCount)).map((c) => {
                      if (c > practicesCount) {
                        return (
                          <td key={`prac-${c}`} className="px-2.5 py-2.5 text-muted-foreground/40">
                            ·
                          </td>
                        );
                      }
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
                      {myAttendance.practicesPresentCount} / {practicesCount}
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
