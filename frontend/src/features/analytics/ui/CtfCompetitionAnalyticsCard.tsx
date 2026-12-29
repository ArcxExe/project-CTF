import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import type {
  CtfCompetitionAnalyticsResponse,
  CtfCompetitionStudentAnalytics,
} from "@/shared/api/services/analytics";
import { cn } from "@/shared/lib/cn";
import { formatDateTime, formatDuration } from "@/shared/lib/formatDuration";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Loader } from "@/shared/ui/Loader/Loader";

interface CtfCompetitionAnalyticsCardProps {
  data: CtfCompetitionAnalyticsResponse | null;
  selectedCompetitionId: string;
  onSelectCompetition: (competitionId: string) => void;
  onSelectStudent: (studentId: string) => void;
  isLoading?: boolean;
  initialStudentSearch?: string;
}

const getCtfStudentStatusMeta = (status: CtfCompetitionStudentAnalytics["status"]) => {
  switch (status) {
    case "COMPLETED":
      return { tone: "success" as const, label: "Решено всё" };
    case "PARTIAL":
      return { tone: "info" as const, label: "Частично" };
    case "IN_PROGRESS":
      return { tone: "warning" as const, label: "В процессе" };
    case "TIME_EXPIRED":
      return { tone: "danger" as const, label: "Не успел" };
    default:
      return { tone: "neutral" as const, label: "Не приступал" };
  }
};

export const CtfCompetitionAnalyticsCard = ({
  data,
  selectedCompetitionId,
  onSelectCompetition,
  onSelectStudent,
  isLoading = false,
  initialStudentSearch = "",
}: CtfCompetitionAnalyticsCardProps) => {
  const [viewMode, setViewMode] = useState<"students" | "tasks">("students");
  const [studentSearch, setStudentSearch] = useState(initialStudentSearch);
  const prevInitialSearchRef = useRef(initialStudentSearch);
  const [expandedStudentId, setExpandedStudentId] = useState<string>("");

  useEffect(() => {
    if (initialStudentSearch !== prevInitialSearchRef.current) {
      prevInitialSearchRef.current = initialStudentSearch;
      setStudentSearch(initialStudentSearch);
    }
  }, [initialStudentSearch]);

  const competitions = data?.competitions ?? [];
  const selectedCompetition = data?.selectedCompetition ?? null;
  const students = data?.students ?? [];
  const tasks = data?.tasks ?? [];

  useEffect(() => {
    setExpandedStudentId((prev) =>
      students.some((s) => s.studentId === prev) ? prev : "",
    );
  }, [selectedCompetitionId, students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  const expandedStudent = useMemo(
    () => students.find((s) => s.studentId === expandedStudentId) ?? null,
    [students, expandedStudentId],
  );

  return (
    <Card className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground sm:text-lg">
            Аналитика по CTF-соревнованиям
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Результаты студентов по конкретному CTF: количество решённых задач, баллы и затраченное время.
          </p>
        </div>

        {competitions.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:min-w-[460px]">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">CTF-соревнование</span>
              <select
                aria-label="Выбор CTF-соревнования"
                className="ui-input"
                value={selectedCompetitionId || data?.selectedCompetitionId || ""}
                onChange={(e) => onSelectCompetition(e.target.value)}
              >
                {competitions.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.title} ({comp.solvedStudentsCount}/{students.length || comp.participatedStudentsCount})
                  </option>
                ))}
              </select>
            </label>

            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск студента</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  aria-label="Поиск студента в CTF"
                  className="ui-input pl-9"
                  placeholder="ФИО или группа..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>
            </label>
          </div>
        )}
      </div>

      {isLoading ? (
        <Loader label="Загрузка аналитики CTF..." />
      ) : competitions.length === 0 || !selectedCompetition ? (
        <p className="text-sm text-muted-foreground">
          CTF-соревнования ещё не созданы.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <span className="block text-xs text-muted-foreground">Решили хотя бы 1 задачу</span>
              <strong className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">
                {selectedCompetition.solvedStudentsCount} / {students.length}
              </strong>
            </div>
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <span className="block text-xs text-muted-foreground">Средний балл (из макс.)</span>
              <strong className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">
                {selectedCompetition.avgScore.toFixed(1)} / {selectedCompetition.maxScore}
              </strong>
            </div>
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <span className="block text-xs text-muted-foreground">Задач в CTF</span>
              <strong className="mt-0.5 block text-lg font-bold text-foreground tabular-nums">
                {selectedCompetition.totalTasksCount}
              </strong>
            </div>
            <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
              <span className="block text-xs text-muted-foreground">Окно проведения</span>
              <strong className="mt-0.5 block text-xs font-semibold text-foreground tabular-nums">
                {selectedCompetition.startDate
                  ? `С ${formatDateTime(selectedCompetition.startDate)}`
                  : "Старт: открыто сразу"}
                {selectedCompetition.endDate
                  ? ` · До ${formatDateTime(selectedCompetition.endDate)}`
                  : ""}
              </strong>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Режим аналитики CTF"
            className="flex flex-wrap gap-2 border-b border-border pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "students"}
              onClick={() => setViewMode("students")}
              className={cn(
                "min-h-[40px] rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewMode === "students"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-surface-hover",
              )}
            >
              По студентам ({filteredStudents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "tasks"}
              onClick={() => setViewMode("tasks")}
              className={cn(
                "min-h-[40px] rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewMode === "tasks"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-surface-hover",
              )}
            >
              По задачам CTF ({tasks.length})
            </button>
          </div>

          {viewMode === "students" ? (
            <div className="space-y-4">
              <DataTable
                columns={[
                  {
                    key: "studentName",
                    title: "Студент",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <button
                        type="button"
                        onClick={() => onSelectStudent(r.studentId)}
                        className="inline-block min-h-[36px] rounded-sm text-right font-semibold text-primary underline underline-offset-2 transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0 md:text-left"
                      >
                        {r.studentName}
                      </button>
                    ),
                  },
                  { key: "groupName", title: "Группа" },
                  {
                    key: "status",
                    title: "Статус",
                    render: (r: CtfCompetitionStudentAnalytics) => {
                      const meta = getCtfStudentStatusMeta(r.status);
                      return <Badge tone={meta.tone}>{meta.label}</Badge>;
                    },
                  },
                  {
                    key: "solvedTasksCount",
                    title: "Задачи",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="font-semibold tabular-nums">
                        {r.solvedTasksCount} / {r.totalTasksCount}
                      </span>
                    ),
                  },
                  {
                    key: "scoreAwarded",
                    title: "Баллы (%)",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="font-bold tabular-nums">
                        {r.maxScore > 0
                          ? `${r.scoreAwarded} / ${r.maxScore} (${r.percentage.toFixed(1)}%)`
                          : `${r.scoreAwarded} б.`}
                      </span>
                    ),
                  },
                  {
                    key: "attemptsCount",
                    title: "Попытки",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="tabular-nums">
                        {r.attemptsCount}
                        {r.incorrectAttempts > 0 ? ` (неверн.: ${r.incorrectAttempts})` : ""}
                      </span>
                    ),
                  },
                  {
                    key: "startedAt",
                    title: "Начало",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="tabular-nums">{formatDateTime(r.startedAt)}</span>
                    ),
                  },
                  {
                    key: "lastSolvedAt",
                    title: "Последнее решение",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="tabular-nums">{formatDateTime(r.lastSolvedAt)}</span>
                    ),
                  },
                  {
                    key: "durationSeconds",
                    title: "Потрачено времени",
                    render: (r: CtfCompetitionStudentAnalytics) => (
                      <span className="font-medium tabular-nums">
                        {formatDuration(r.durationSeconds)}
                      </span>
                    ),
                  },
                  {
                    key: "details",
                    title: "Детали",
                    render: (r: CtfCompetitionStudentAnalytics) => {
                      const isExpanded = expandedStudentId === r.studentId;
                      return (
                        <Button
                          size="sm"
                          variant={isExpanded ? "primary" : "secondary"}
                          onClick={() =>
                            setExpandedStudentId((prev) =>
                              prev === r.studentId ? "" : r.studentId,
                            )
                          }
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Скрыть</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Задачи</span>
                            </>
                          )}
                        </Button>
                      );
                    },
                  },
                ]}
                rows={filteredStudents}
              />

              {expandedStudent && (
                <div className="space-y-3 rounded-sm border border-border bg-muted/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">
                        Задачи студента «{expandedStudent.studentName}» в CTF «{selectedCompetition.title}»
                      </h4>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Решено {expandedStudent.solvedTasksCount} из {expandedStudent.totalTasksCount} · Набрано{" "}
                        {expandedStudent.scoreAwarded} / {expandedStudent.maxScore} б. · Потрачено:{" "}
                        {formatDuration(expandedStudent.durationSeconds)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedStudentId("")}
                    >
                      Закрыть
                    </Button>
                  </div>

                  <DataTable
                    columns={[
                      { key: "challengeName", title: "Задание" },
                      {
                        key: "category",
                        title: "Категория",
                        render: (t) => t.category || "—",
                      },
                      {
                        key: "solved",
                        title: "Статус",
                        render: (t) => (
                          <Badge
                            tone={
                              t.solved
                                ? "success"
                                : t.attemptsCount > 0
                                  ? "info"
                                  : "neutral"
                            }
                          >
                            {t.solved
                              ? "Решено"
                              : t.attemptsCount > 0
                                ? "Есть попытки"
                                : "Не приступал"}
                          </Badge>
                        ),
                      },
                      {
                        key: "scoreAwarded",
                        title: "Баллы",
                        render: (t) => (
                          <span className="tabular-nums">
                            {t.solved ? `${t.scoreAwarded} / ${t.maxScore}` : `— / ${t.maxScore}`}
                          </span>
                        ),
                      },
                      {
                        key: "attemptsCount",
                        title: "Попыток",
                        render: (t) => <span className="tabular-nums">{t.attemptsCount}</span>,
                      },
                      {
                        key: "startedAt",
                        title: "Начало",
                        render: (t) => (
                          <span className="tabular-nums">{formatDateTime(t.startedAt)}</span>
                        ),
                      },
                      {
                        key: "solvedAt",
                        title: "Решение",
                        render: (t) => (
                          <span className="tabular-nums">{formatDateTime(t.solvedAt)}</span>
                        ),
                      },
                      {
                        key: "durationSeconds",
                        title: "Потрачено времени",
                        render: (t) => (
                          <span className="font-medium tabular-nums">
                            {formatDuration(t.durationSeconds)}
                          </span>
                        ),
                      },
                    ]}
                    rows={expandedStudent.tasks}
                  />
                </div>
              )}
            </div>
          ) : (
            <DataTable
              columns={[
                { key: "challengeName", title: "Задание" },
                {
                  key: "category",
                  title: "Категория",
                  render: (r) => r.category || "—",
                },
                {
                  key: "maxScore",
                  title: "Макс. балл",
                  render: (r) => <span className="tabular-nums">{r.maxScore}</span>,
                },
                {
                  key: "solvePercentage",
                  title: "Решили",
                  render: (r) => (
                    <span className="tabular-nums">
                      {r.solvedCount} / {r.totalStudentsCount} ({r.solvePercentage.toFixed(1)}%)
                    </span>
                  ),
                },
                { key: "firstBloodStudentName", title: "First Blood" },
                {
                  key: "firstBloodTime",
                  title: "Время FB",
                  render: (r) => (
                    <span className="tabular-nums">{formatDateTime(r.firstBloodTime)}</span>
                  ),
                },
                {
                  key: "incorrectAttempts",
                  title: "Неверных попыток",
                  render: (r) => <span className="tabular-nums">{r.incorrectAttempts}</span>,
                },
                {
                  key: "avgSolveDurationSeconds",
                  title: "Ср. время решения",
                  render: (r) => (
                    <span className="font-medium tabular-nums">
                      {formatDuration(r.avgSolveDurationSeconds)}
                    </span>
                  ),
                },
              ]}
              rows={tasks}
            />
          )}
        </>
      )}
    </Card>
  );
};
