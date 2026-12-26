import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  Flag,
  FlaskConical,
  FolderOpen,
  RefreshCw,
  Target,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  studentDashboardApi,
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

export const ParticipantDashboardPage = () => {
  const { push } = useToastStore();
  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await studentDashboardApi.getDashboard();
      setData(response);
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
  const progressPercent = Math.min(100, Math.max(0, Number(data.totalScore ?? 0)));
  const labsTotal = Math.max(1, data.labsSummary.totalCount || 8);
  const labsPercent = Math.min(100, Math.max(0, (data.labsSummary.completedCount / labsTotal) * 100));
  const subtitleParts = [data.fullName, data.groupName].filter(Boolean);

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
                  {data.currentGrade === null
                    ? "Оценка появится после подтверждения привязки и зачёта лабораторных работ."
                    : data.nextGrade !== null && data.pointsToNextGrade !== null
                      ? `До оценки «${data.nextGrade}» не хватает ${formatScore(data.pointsToNextGrade)}% рейтинга`
                      : "Достигнута максимальная оценка — отличная работа!"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data.currentGrade !== null && (
                <Badge tone={data.currentGrade >= 4 ? "success" : data.currentGrade === 3 ? "warning" : "danger"}>
                  Текущая оценка: {data.currentGrade}
                </Badge>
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
              <span className="font-semibold text-foreground">{formatScore(data.totalScore)}%</span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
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
            </div>
          </div>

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
