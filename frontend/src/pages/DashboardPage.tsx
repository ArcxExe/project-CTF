import { useEffect, useState } from "react";
import { Compass, Flag, ShieldCheck, Target, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { auditLogsApi, type AuditLog } from "@/shared/api/services/auditLogs";
import { dashboardApi, type DashboardStats } from "@/shared/api/services/dashboard";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

export const DashboardPage = () => {
  const { push } = useToastStore();
  const [stats, setStats] = useState<DashboardStats>({
    registeredStudents: 0,
    publishedChallenges: 0,
    solvedChallenges: 0,
    attemptsCount: 0,
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isLoadingAllLogs, setIsLoadingAllLogs] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void dashboardApi
      .getStats()
      .then((data) => {
        setStats(data);
        if (Array.isArray(data.recentAuditLogs)) {
          setAuditLogs(
            data.recentAuditLogs.map((raw: any) => ({
              id: String(raw.id ?? ""),
              timestamp: String(raw.timestamp ?? ""),
              user: String(raw.user ?? raw.username ?? ""),
              role: String(raw.role ?? ""),
              action: String(raw.action ?? raw.actionType ?? ""),
              target: String(raw.target ?? raw.targetObject ?? ""),
              oldValue: raw.oldValue,
              newValue: raw.newValue,
              details: raw.details,
              ip: String(raw.ip ?? raw.ipAddress ?? ""),
            })),
          );
        }
      })
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить dashboard",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  const handleLoadAllAuditLogs = async () => {
    setIsLoadingAllLogs(true);
    try {
      const all = await auditLogsApi.getAll();
      setAuditLogs(all);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить журнал аудита",
        variant: "error",
      });
    } finally {
      setIsLoadingAllLogs(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем dashboard..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Административная панель"
        subtitle="Сводка учебной CTF-платформы и быстрый переход к ключевым рабочим разделам."
        actions={<Badge tone="success">backend live</Badge>}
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
              <a
                className="font-medium text-primary hover:underline"
                href="#dashboard-audit-log"
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById("dashboard-audit-log")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                Журнал действий для аудита (ниже на странице)
              </a>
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
        <div id="dashboard-audit-log" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-foreground">
                Журнал действий для аудита
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Последние события безопасности, входов, оценивания и изменений в системе.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              disabled={isLoadingAllLogs}
              onClick={() => void handleLoadAllAuditLogs()}
            >
              {isLoadingAllLogs ? "Загружаем..." : "Загрузить полный журнал"}
            </Button>
          </div>

          <DataTable
            columns={[
              {
                key: "timestamp",
                title: "Время",
                render: (row) => (
                  <span className="tabular-nums">
                    {row.timestamp ? new Date(row.timestamp).toLocaleString("ru-RU") : "—"}
                  </span>
                ),
              },
              { key: "user", title: "Пользователь", render: (row) => row.user || "—" },
              { key: "role", title: "Роль", render: (row) => row.role || "—" },
              { key: "action", title: "Действие", render: (row) => row.action || "—" },
              { key: "target", title: "Объект", render: (row) => row.target || "—" },
              {
                key: "newValue",
                title: "Подробности / Изменение",
                render: (row) =>
                  row.oldValue && row.newValue
                    ? `${row.oldValue} → ${row.newValue}`
                    : row.newValue || row.details || "—",
              },
            ]}
            rows={auditLogs}
          />
        </div>
      </Card>
    </div>
  );
};
