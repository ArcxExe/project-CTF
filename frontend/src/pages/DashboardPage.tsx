import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  ClipboardCheck,
  Compass,
  Flag,
  FlaskConical,
  FolderOpen,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Target,
  UserCheck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  formatAuditTimestamp,
  formatSummary,
  getActionMeta,
  getActorDisplay,
} from "@/features/audit/lib/auditFormat";
import { AuditLogDetailModal } from "@/features/audit/ui/AuditLogDetailModal";
import { useAuthStore } from "@/features/auth/model/authStore";
import { useChatUpdates } from "@/features/messaging/updates";
import { normalizeAuditLog, type AuditLog } from "@/shared/api/services/auditLogs";
import { dashboardApi, type DashboardStats } from "@/shared/api/services/dashboard";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

export const DashboardPage = () => {
  const { push } = useToastStore();
  const currentUserId = useAuthStore((s) => s.currentUser?.id);
  const { unread } = useChatUpdates(currentUserId);
  const [stats, setStats] = useState<DashboardStats>({
    registeredStudents: 0,
    publishedChallenges: 0,
    solvedChallenges: 0,
    attemptsCount: 0,
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const loadStats = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);
    try {
      const data = await dashboardApi.getStats();
      setStats(data);
      setLastUpdatedAt(new Date());
      if (Array.isArray(data.recentAuditLogs)) {
        setAuditLogs(data.recentAuditLogs.map(normalizeAuditLog));
      } else {
        setAuditLogs([]);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Не удалось загрузить данные обзора";
      setLoadError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [push]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const statusTone = !isOnline || loadError ? "danger" : isRefreshing ? "warning" : "success";
  const statusLabel =
    !isOnline || loadError
      ? "Нет связи"
      : isRefreshing
        ? "Обновление"
        : lastUpdatedAt
          ? `Обновлено ${lastUpdatedAt.toLocaleTimeString("ru-RU", {
              hour: "2-digit",
              minute: "2-digit",
            })}`
          : "Загружено";
  const statusTitle = !isOnline
    ? "Нет подключения к сети"
    : loadError
      ? loadError
      : lastUpdatedAt
        ? `Обновлено в ${lastUpdatedAt.toLocaleTimeString("ru-RU")}`
        : "Ожидание данных";

  const statusActions = (
    <div className="flex items-center gap-2">
      <span title={statusTitle}>
        <Badge tone={statusTone} className="tabular-nums">
          {statusTone === "success" && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
          )}
          <span>{statusLabel}</span>
        </Badge>
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-label="Обновить обзор"
        title="Обновить данные обзора"
        disabled={isRefreshing}
        onClick={() => void loadStats(true)}
      >
        <RefreshCw
          className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
          aria-hidden="true"
        />
        <span>Обновить</span>
      </Button>
    </div>
  );

  if (isLoading) {
    return <Loader label="Загружаем обзор..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Обзор"
          subtitle="Сводка учебной CTF-платформы и быстрый переход к ключевым рабочим разделам."
          actions={statusActions}
        />
        <Card>
          <div role="alert" className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <div className="space-y-1">
                <p className="m-0 text-sm font-semibold text-foreground">
                  Не удалось загрузить данные панели
                </p>
                <p className="m-0 text-sm text-muted-foreground">{loadError}</p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => void loadStats()}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Повторить</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Обзор"
        subtitle="Сводка учебной CTF-платформы и быстрый переход к ключевым рабочим разделам."
        actions={statusActions}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Профилей студентов в курсе
              </span>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {stats.registeredStudents}
            </strong>
            <Badge tone="success" className="w-fit whitespace-normal text-left leading-snug">
              в ведомости · всего учётных записей:{" "}
              {stats.totalUsersCount ?? stats.registeredStudents}
            </Badge>
          </div>
        </Card>

        <Card>
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">Заданий</span>
              <Flag className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {stats.publishedChallenges}
            </strong>
            <Badge tone="info" className="w-fit whitespace-normal text-left leading-snug">
              опубликовано · тестов: {stats.publishedTestsCount ?? 0}
            </Badge>
          </div>
        </Card>

        <Card className="sm:col-span-2 lg:col-span-1">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">Попыток</span>
              <Target className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {stats.attemptsCount}
            </strong>
            <Badge tone="neutral" className="w-fit tabular-nums">
              {stats.solvedChallenges} решений
            </Badge>
          </div>
        </Card>
      </div>

      {(() => {
        const pendingBindings = stats.pendingBindingsCount ?? 0;
        const pendingQuizReviews = stats.pendingQuizReviewsCount ?? 0;
        const pendingLabs = stats.pendingLabsCount ?? 0;
        const attentionItems = [
          {
            to: "/admin/students",
            label: "Заявки на привязку",
            count: pendingBindings,
            emptyText: "Нет заявок",
            icon: UserCheck,
          },
          {
            to: "/admin/tests",
            label: "Тесты на проверке",
            count: pendingQuizReviews,
            emptyText: "Очередь пуста",
            icon: ClipboardCheck,
          },
          {
            to: "/admin/rating?tab=labs",
            label: "Лабораторные ждут зачёта",
            count: pendingLabs,
            emptyText: "Всё проверено",
            icon: FlaskConical,
          },
        ];

        return (
          <section aria-label="Требует внимания" className="space-y-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Требует внимания
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {attentionItems.map((item) => {
                const Icon = item.icon;
                const hasPending = item.count > 0;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="group block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Card className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-surface-hover">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary"
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.label}
                          </span>
                        </div>
                        <Badge
                          tone={hasPending ? "warning" : "success"}
                          className="shrink-0 tabular-nums"
                        >
                          {hasPending ? item.count : item.emptyText}
                        </Badge>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })()}

      <section aria-label="Быстрый доступ" className="space-y-2.5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Быстрый доступ
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              to: "/admin/messages",
              label: "Сообщения",
              description: "Переписка со студентами",
              icon: MessageSquare,
              badge: unread > 0 ? unread : null,
            },
            {
              to: "/admin/materials",
              label: "Материалы",
              description: "Файлы и методички курса",
              icon: FolderOpen,
              badge: null,
            },
            {
              to: "/admin/ai-support",
              label: "ИИ-поддержка",
              description: "База знаний и помощник",
              icon: Bot,
              badge: null,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="group block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-surface-hover">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className="h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground">
                          {item.label}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </div>
                      </div>
                    </div>
                    {item.badge !== null ? (
                      <Badge tone="danger" className="shrink-0 tabular-nums">
                        {item.badge}
                      </Badge>
                    ) : (
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <h3 className="text-base font-semibold text-foreground">Операционные разделы</h3>
          </div>
          <ul className="mt-3 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-muted-foreground">
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/students">
                Студенты и санкции (статусы)
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/groups">
                Группы
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/streams">
                Потоки
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/labs">
                Лабораторные баллы
              </Link>{" "}
              и{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/attendance">
                Посещаемость
              </Link>
            </li>
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/competitions">
                Соревнования
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/tests">
                Тесты и КТ
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/tasks">
                Категории и банк заданий
              </Link>
            </li>
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/rating">
                Рейтинг, ведомость и ручные корректировки баллов
              </Link>
              ,{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/promo-codes">
                Промокоды
              </Link>{" "}
              и{" "}
              <Link className="font-medium text-primary hover:underline" to="/admin/grading-scales">
                Шкалы оценивания
              </Link>
            </li>
          </ul>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <h3 className="text-base font-semibold text-foreground">Контроль и выгрузки</h3>
          </div>
          <ul className="mt-3 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-muted-foreground">
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/analytics">
                Аналитика активности, успеваемости и качества заданий
              </Link>
            </li>
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/audit">
                Журнал действий для аудита
              </Link>
            </li>
            <li>
              <Link className="font-medium text-primary hover:underline" to="/admin/progress">
                Отчёты и выгрузки по учебным потокам, группам и ведомости
              </Link>
            </li>
          </ul>
        </Card>
      </div>

      <Card>
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-foreground">Последние действия</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Последние события в системе. Поиск, фильтры и выбор периода — в полном журнале.
              </p>
            </div>
            <Link to="/admin/audit" className="w-full shrink-0 sm:w-auto">
              <Button className="w-full sm:w-auto">
                <span>Открыть журнал аудита</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Button>
            </Link>
          </div>

          {auditLogs.length > 0 ? (
            <div className="divide-y divide-border border-t border-border">
              {auditLogs.slice(0, 5).map((row) => {
                const actionMeta = getActionMeta(row.action);
                const actor = getActorDisplay(row);
                const summary = formatSummary(row);
                const ts = formatAuditTimestamp(row.timestamp);
                return (
                  <div
                    key={row.id || `${row.timestamp}-${row.action}-${row.user}`}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Badge tone={actionMeta.tone}>{actionMeta.label}</Badge>
                      <span className="text-sm font-medium text-foreground">{actor.primary}</span>
                      <span className="truncate text-xs text-muted-foreground" title={summary}>
                        · {summary}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xs text-muted-foreground tabular-nums">{ts.full}</span>
                      <button
                        type="button"
                        className="text-xs font-medium text-primary hover:underline"
                        onClick={() => setSelectedLog(row)}
                      >
                        Детали
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="border-t border-border py-6 text-center text-sm text-muted-foreground">
              Пока нет событий в журнале
            </div>
          )}
        </div>
      </Card>

      <AuditLogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
};
