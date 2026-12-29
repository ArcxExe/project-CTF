import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FolderOpen,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  buildGoogleCalendarUrl,
  formatDateTimeShort,
  formatRemainingDuration,
  formatSessionDate,
  formatTimeRange,
} from "@/features/schedule/lib/calendarExport";
import { materialsApi } from "@/shared/api/services/materials";
import { scheduleApi } from "@/shared/api/services/schedule";
import { cn } from "@/shared/lib/cn";
import type { AttendanceStatus, SessionType } from "@/shared/types/attendance";
import type { CourseMaterial } from "@/shared/types/material";
import type { ScheduleMaterialRef, ScheduleSession, StudentScheduleOverview } from "@/shared/types/schedule";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type TimeFilter = "ALL" | "UPCOMING" | "PAST";

const ATTENDANCE_BADGE: Record<AttendanceStatus, { label: string; tone: "success" | "danger" | "warning" | "info" }> = {
  PRESENT: { label: "П — присутствовал", tone: "success" },
  ABSENT: { label: "Н — пропуск", tone: "danger" },
  EXCUSED: { label: "У — уваж. причина", tone: "warning" },
  SELF_MARKED: { label: "О — отметка отправлена", tone: "info" },
};

export const ParticipantSchedulePage = () => {
  const { push } = useToastStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [overview, setOverview] = useState<StudentScheduleOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("ALL");
  const [typeFilter, setTypeFilter] = useState<"" | SessionType>("");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    () => searchParams.get("session"),
  );
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadSchedule = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await scheduleApi.getMySchedule();
      setOverview(data);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Не удалось загрузить расписание";
      setLoadError(msg);
      push({ title: msg, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  useEffect(() => {
    const paramId = searchParams.get("session");
    if (paramId) {
      setSelectedSessionId(paramId);
    }
  }, [searchParams]);

  const openSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    const next = new URLSearchParams(searchParams);
    next.set("session", sessionId);
    setSearchParams(next, { replace: true });
  };

  const closeSession = () => {
    setSelectedSessionId(null);
    const next = new URLSearchParams(searchParams);
    next.delete("session");
    setSearchParams(next, { replace: true });
  };

  const selectedSession = useMemo(
    () => overview?.sessions.find((s) => s.id === selectedSessionId) ?? null,
    [overview, selectedSessionId],
  );

  const applySessionUpdate = (updated: ScheduleSession) => {
    setOverview((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        sessions: curr.sessions.map((s) => (s.id === updated.id ? updated : s)),
      };
    });
  };

  const handleCheckIn = async (session: ScheduleSession) => {
    setIsCheckingIn(true);
    try {
      const updated = await scheduleApi.checkIn(session.id);
      applySessionUpdate(updated);
      push({
        title: "Отметка присутствия (О) отправлена преподавателю",
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось отметиться",
        variant: "error",
      });
    } finally {
      setIsCheckingIn(false);
    }
  };

  const handleCancelCheckIn = async (session: ScheduleSession) => {
    setIsCheckingIn(true);
    try {
      const updated = await scheduleApi.cancelCheckIn(session.id);
      applySessionUpdate(updated);
      push({ title: "Отметка присутствия отменена", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось отменить отметку",
        variant: "error",
      });
    } finally {
      setIsCheckingIn(false);
    }
  };

  const handleExportAllIcs = async () => {
    try {
      await scheduleApi.downloadAllIcs();
      push({ title: "Файл расписания schedule.ics скачан", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось экспортировать расписание",
        variant: "error",
      });
    }
  };

  const handleExportSessionIcs = async (session: ScheduleSession) => {
    try {
      await scheduleApi.downloadSessionIcs(session);
      push({ title: "Событие .ics скачано", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скачать .ics",
        variant: "error",
      });
    }
  };

  const handleDownloadMaterial = async (material: ScheduleMaterialRef) => {
    try {
      await materialsApi.download(material as unknown as CourseMaterial);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скачать материал",
        variant: "error",
      });
    }
  };

  const filteredSessions = useMemo(() => {
    if (!overview) return [];
    return overview.sessions.filter((s) => {
      if (typeFilter && s.sessionType !== typeFilter) return false;
      const endMs = new Date(s.endsAt).getTime();
      if (timeFilter === "UPCOMING" && endMs < nowMs) return false;
      if (timeFilter === "PAST" && endMs >= nowMs) return false;
      return true;
    });
  }, [overview, typeFilter, timeFilter, nowMs]);

  if (isLoading) {
    return <Loader label="Загружаем расписание..." />;
  }

  if (loadError || !overview) {
    return (
      <div className="space-y-5">
        <PageHeader title="Расписание занятий" />
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-danger">{loadError ?? "Расписание недоступно"}</p>
            <Button type="button" variant="secondary" onClick={() => void loadSchedule()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Повторить</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const subtitleParts = [
    overview.groupName,
    overview.flowName,
    `Лекций: ${overview.lecturesCount} · Практик: ${overview.practicesCount}`,
  ].filter(Boolean);

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Расписание занятий"
        subtitle={subtitleParts.join(" · ")}
        actions={
          <Button
            type="button"
            variant="secondary"
            disabled={overview.sessions.length === 0}
            onClick={() => void handleExportAllIcs()}
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Экспорт в календарь (.ics)</span>
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex gap-1 rounded-sm border border-border bg-muted p-1"
            role="group"
            aria-label="Фильтр по времени"
          >
            {(
              [
                { value: "ALL", label: "Все" },
                { value: "UPCOMING", label: "Предстоящие" },
                { value: "PAST", label: "Прошедшие" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={timeFilter === opt.value}
                onClick={() => setTimeFilter(opt.value)}
                className={cn(
                  "min-h-[34px] rounded-sm px-3 text-xs font-semibold transition-colors sm:text-sm",
                  timeFilter === opt.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="inline-flex gap-1 rounded-sm border border-border bg-muted p-1"
            role="group"
            aria-label="Фильтр по типу"
          >
            {(
              [
                { value: "", label: "Все типы" },
                { value: "LECTURE", label: "Лекции" },
                { value: "PRACTICE", label: "Практики" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value || "all"}
                type="button"
                aria-pressed={typeFilter === opt.value}
                onClick={() => setTypeFilter(opt.value)}
                className={cn(
                  "min-h-[34px] rounded-sm px-3 text-xs font-semibold transition-colors sm:text-sm",
                  typeFilter === opt.value
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {filteredSessions.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-muted-foreground">
            {overview.sessions.length === 0
              ? "Преподаватель пока не назначил занятия в расписании."
              : "Нет занятий, подходящих под выбранные фильтры."}
          </p>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filteredSessions.map((session) => {
            const isLecture = session.sessionType === "LECTURE";
            const startMs = new Date(session.startsAt).getTime();
            const endMs = new Date(session.endsAt).getTime();
            const isLive = nowMs >= startMs && nowMs <= endMs;
            const attMeta = session.myAttendanceStatus
              ? ATTENDANCE_BADGE[session.myAttendanceStatus]
              : null;

            return (
              <button
                key={session.id}
                type="button"
                onClick={() => openSession(session.id)}
                className={cn(
                  "w-full rounded-md border bg-surface p-4 text-left transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isLive ? "border-primary/70 shadow-sm" : "border-border",
                )}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={isLecture ? "info" : "neutral"}>
                        {isLecture ? "Лекция" : "Практика"} №{session.cycleNumber}
                      </Badge>
                      {isLive && (
                        <Badge tone="success">
                          Идёт сейчас · {formatRemainingDuration(session.endsAt, nowMs)}
                        </Badge>
                      )}
                      {attMeta && <Badge tone={attMeta.tone}>{attMeta.label}</Badge>}
                    </div>
                    <h3 className="text-base font-semibold text-foreground">{session.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="capitalize">{formatSessionDate(session.startsAt)}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatTimeRange(session.startsAt, session.endsAt)}
                        </span>
                      </span>
                      {session.location && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{session.location}</span>
                        </span>
                      )}
                      {session.materials.length > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Материалов: {session.materials.length}</span>
                        </span>
                      )}
                    </div>
                    {session.description && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">
                        {session.description}
                      </p>
                    )}
                  </div>

                  {session.canCheckIn && (
                    <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-sm bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Можно отметиться
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selectedSession)}
        title={
          selectedSession
            ? `${selectedSession.sessionType === "LECTURE" ? "Лекция" : "Практика"} №${selectedSession.cycleNumber}: ${selectedSession.title}`
            : "Занятие"
        }
        onClose={closeSession}
      >
        {selectedSession && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={selectedSession.sessionType === "LECTURE" ? "info" : "neutral"}>
                  {selectedSession.sessionType === "LECTURE" ? "Лекция" : "Практика"} №
                  {selectedSession.cycleNumber}
                </Badge>
                {nowMs >= new Date(selectedSession.startsAt).getTime() &&
                  nowMs <= new Date(selectedSession.endsAt).getTime() && (
                    <Badge tone="success">
                      Идёт сейчас · {formatRemainingDuration(selectedSession.endsAt, nowMs)}
                    </Badge>
                  )}
                {selectedSession.myAttendanceStatus && (
                  <Badge tone={ATTENDANCE_BADGE[selectedSession.myAttendanceStatus].tone}>
                    {ATTENDANCE_BADGE[selectedSession.myAttendanceStatus].label}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="capitalize">{formatSessionDate(selectedSession.startsAt)}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    {formatTimeRange(selectedSession.startsAt, selectedSession.endsAt)}
                  </span>
                </span>
                {selectedSession.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{selectedSession.location}</span>
                  </span>
                )}
              </div>
            </div>

            {selectedSession.description && (
              <div className="space-y-1">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Описание и сообщение преподавателя
                </h4>
                <p className="whitespace-pre-line rounded-sm border border-border bg-muted/40 p-3 text-sm text-foreground">
                  {selectedSession.description}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Материалы к занятию
                </h4>
                <Link
                  to="/participant/materials"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Все материалы
                </Link>
              </div>
              {selectedSession.materials.length === 0 ? (
                <p className="text-xs text-muted-foreground">К этому занятию материалы не прикреплены.</p>
              ) : (
                <div className="space-y-2">
                  {selectedSession.materials.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-sm border border-border bg-muted/30 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FolderOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-foreground">
                            {m.title}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {m.originalFilename}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDownloadMaterial(m)}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Скачать</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-sm border border-border bg-muted/40 p-3.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Присутствие на занятии
              </h4>
              {selectedSession.canCheckIn ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    Окно самоотметки открыто. После нажатия у преподавателя появится синяя метка «О», которую он подтвердит.
                  </p>
                  <Button
                    type="button"
                    disabled={isCheckingIn}
                    onClick={() => void handleCheckIn(selectedSession)}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{isCheckingIn ? "Отмечаем..." : "Отметить присутствие"}</span>
                  </Button>
                </div>
              ) : selectedSession.canCancelCheckIn ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-foreground">
                    Ваша отметка <strong className="text-blue-600 dark:text-blue-400">«О»</strong> отправлена и ожидает подтверждения преподавателем.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isCheckingIn}
                    onClick={() => void handleCancelCheckIn(selectedSession)}
                  >
                    Отменить отметку
                  </Button>
                </div>
              ) : selectedSession.myAttendanceStatus === "SELF_MARKED" ? (
                <p className="text-xs text-foreground">
                  Отметка <strong className="text-blue-600 dark:text-blue-400">«О»</strong> отправлена и ожидает подтверждения преподавателем.
                </p>
              ) : selectedSession.myAttendanceStatus ? (
                <p className="text-xs text-foreground">
                  Преподаватель выставил итоговую отметку:{" "}
                  <strong>{ATTENDANCE_BADGE[selectedSession.myAttendanceStatus].label}</strong>.
                </p>
              ) : nowMs < new Date(selectedSession.checkInOpensAt).getTime() ? (
                <p className="text-xs text-muted-foreground">
                  Отметка присутствия откроется за 15 минут до начала пары ({formatDateTimeShort(selectedSession.checkInOpensAt)}).
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Занятие уже завершилось, самоотметка недоступна.
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Добавить в календарь
              </h4>
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildGoogleCalendarUrl(selectedSession)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  <CalendarPlus className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Google Календарь</span>
                  <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleExportSessionIcs(selectedSession)}
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Apple / .ics</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
