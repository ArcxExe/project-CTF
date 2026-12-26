import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { adminProgressApi, type AdminProgressRow } from "@/shared/api/services/adminProgress";
import { adminChallengesApi, type Challenge } from "@/shared/api/services/challenges";
import { groupsApi } from "@/shared/api/services/groups";
import { reportsApi } from "@/shared/api/services/reports";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import type { Group, Stream, Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

export const AdminProgressPage = () => {
  const { push } = useToastStore();

  const [rows, setRows] = useState<AdminProgressRow[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Report filters
  const [reportFlowId, setReportFlowId] = useState("");
  const [reportGroupId, setReportGroupId] = useState("");
  const [solutionTaskId, setSolutionTaskId] = useState("");
  const [solutionStudentId, setSolutionStudentId] = useState("");
  const [solutionStatus, setSolutionStatus] = useState<"" | "true" | "false">("");

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Progress table filters
  const [search, setSearch] = useState("");
  const [tableGroupFilter, setTableGroupFilter] = useState("");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [progressData, streamsData, groupsData, challengesData, studentsData] =
        await Promise.all([
          adminProgressApi.getAll(),
          streamsApi.getAll().catch(() => [] as Stream[]),
          groupsApi.getAll().catch(() => [] as Group[]),
          adminChallengesApi.getAll().catch(() => [] as Challenge[]),
          studentsApi.getAll().catch(() => [] as Student[]),
        ]);
      setRows(progressData);
      setStreams(streamsData);
      setGroups(groupsData);
      setChallenges(challengesData);
      setStudents(studentsData);
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Не удалось загрузить прогресс участников";
      setLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredReportGroups = useMemo(() => {
    if (!reportFlowId) return groups;
    return groups.filter((g) => g.streamId === reportFlowId);
  }, [groups, reportFlowId]);

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) =>
        (a.fullName || a.nickname).localeCompare(b.fullName || b.nickname, "ru"),
      ),
    [students],
  );

  const sortedChallenges = useMemo(
    () => [...challenges].sort((a, b) => a.title.localeCompare(b.title, "ru")),
    [challenges],
  );

  const tableGroups = useMemo(() => {
    const unique = new Set<string>();
    for (const row of rows) {
      if (row.group) unique.add(row.group);
    }
    return [...unique].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (tableGroupFilter && row.group !== tableGroupFilter) {
        return false;
      }
      if (!query) return true;
      return (
        row.participant.toLowerCase().includes(query) ||
        row.group.toLowerCase().includes(query)
      );
    });
  }, [rows, search, tableGroupFilter]);

  const hasTableFilters = Boolean(search.trim() || tableGroupFilter);

  const runDownload = async (
    key: string,
    action: () => Promise<void>,
    successTitle: string,
  ) => {
    setDownloadingKey(key);
    try {
      await action();
      push({ title: successTitle, variant: "success" });
    } catch (error: unknown) {
      push({
        title: error instanceof Error && error.message ? error.message : "Не удалось скачать отчёт",
        variant: "error",
      });
    } finally {
      setDownloadingKey(null);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем отчёты и прогресс..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Отчёты и прогресс"
        subtitle="Выгрузка регламентированных отчётов по потокам, решениям CTF и корректировкам, а также таблица прогресса участников."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" className="tabular-nums">
              Участников: {rows.length}
            </Badge>
            <Button type="button" variant="secondary" onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Обновить</span>
            </Button>
          </div>
        }
      />

      <section aria-label="Выгрузка регламентированных отчётов" className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Выгрузка регламентированных отчётов
        </h2>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Card 1: Final student report */}
          <Card className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-foreground">
                    Итоговый отчёт по студентам
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Баллы ЛР, КТ, CTF, бонусы/штрафы, S%, рекомендуемая и итоговая оценки, допуск 8/8 ЛР.
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Поток</span>
                  <select
                    className="ui-input"
                    value={reportFlowId}
                    onChange={(e) => {
                      setReportFlowId(e.target.value);
                      setReportGroupId("");
                    }}
                  >
                    <option value="">Все потоки</option>
                    {streams.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Группа</span>
                  <select
                    className="ui-input"
                    value={reportGroupId}
                    onChange={(e) => setReportGroupId(e.target.value)}
                  >
                    <option value="">Все группы</option>
                    {filteredReportGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                disabled={downloadingKey !== null}
                onClick={() =>
                  void runDownload(
                    "final-xlsx",
                    () =>
                      reportsApi.downloadFinalStudentReport({
                        flowId: reportFlowId || undefined,
                        groupId: reportGroupId || undefined,
                        format: "xlsx",
                      }),
                    "Итоговый отчёт (XLSX) сформирован",
                  )
                }
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadingKey === "final-xlsx" ? "Формирование..." : "Скачать XLSX"}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={downloadingKey !== null}
                onClick={() =>
                  void runDownload(
                    "final-csv",
                    () =>
                      reportsApi.downloadFinalStudentReport({
                        flowId: reportFlowId || undefined,
                        groupId: reportGroupId || undefined,
                        format: "csv",
                      }),
                    "Итоговый отчёт (CSV) сформирован",
                  )
                }
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadingKey === "final-csv" ? "Формирование..." : "Скачать CSV"}</span>
              </Button>
            </div>
          </Card>

          {/* Card 2: Solutions log */}
          <Card className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <Terminal className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-foreground">Лог решений CTF</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Все попытки сдачи флагов с ФИО, группой, задачей, результатом, баллами и временем.
                  </p>
                </div>
              </div>

              <div className="grid gap-3">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Задача</span>
                  <select
                    className="ui-input"
                    value={solutionTaskId}
                    onChange={(e) => setSolutionTaskId(e.target.value)}
                  >
                    <option value="">Все задачи</option>
                    {sortedChallenges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Студент</span>
                  <select
                    className="ui-input"
                    value={solutionStudentId}
                    onChange={(e) => setSolutionStudentId(e.target.value)}
                  >
                    <option value="">Все студенты</option>
                    {sortedStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || s.nickname} ({s.group || "Без группы"})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Статус попытки</span>
                  <select
                    className="ui-input"
                    value={solutionStatus}
                    onChange={(e) => setSolutionStatus(e.target.value as "" | "true" | "false")}
                  >
                    <option value="">Все</option>
                    <option value="true">Только верные</option>
                    <option value="false">Только неверные</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={downloadingKey !== null}
                onClick={() =>
                  void runDownload(
                    "solutions-csv",
                    () =>
                      reportsApi.downloadSolutionsLog({
                        taskId: solutionTaskId || undefined,
                        studentId: solutionStudentId || undefined,
                        correct:
                          solutionStatus === ""
                            ? undefined
                            : solutionStatus === "true",
                      }),
                    "Лог решений (CSV) сформирован",
                  )
                }
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadingKey === "solutions-csv" ? "Формирование..." : "Скачать CSV"}</span>
              </Button>
            </div>
          </Card>

          {/* Card 3: Admin adjustments history */}
          <Card className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <History className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-foreground">
                    История корректировок баллов
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Сводная выгрузка ручных изменений баллов CTF и лабораторных работ с указанием
                    причины, автора и времени изменения.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={downloadingKey !== null}
                onClick={() =>
                  void runDownload(
                    "adjustments-csv",
                    () => reportsApi.downloadAdminAdjustmentsHistory(),
                    "История корректировок (CSV) сформирована",
                  )
                }
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadingKey === "adjustments-csv" ? "Формирование..." : "Скачать CSV"}</span>
              </Button>
            </div>
          </Card>
        </div>
      </section>

      <section aria-label="Прогресс участников" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Прогресс участников
          </h2>
          {hasTableFilters && (
            <span className="text-xs text-muted-foreground tabular-nums">
              Показано: {filteredRows.length} из {rows.length}
            </span>
          )}
        </div>

        {loadError ? (
          <Card>
            <div
              role="alert"
              className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="m-0 text-sm font-semibold text-foreground">
                    Не удалось загрузить прогресс участников
                  </p>
                  <p className="m-0 text-sm text-muted-foreground">{loadError}</p>
                </div>
              </div>
              <Button type="button" variant="secondary" onClick={() => void loadData()}>
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Повторить</span>
              </Button>
            </div>
          </Card>
        ) : (
          <>
            <Card>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
                <div className="min-w-0 sm:col-span-2 lg:flex-1">
                  <label className="ui-field min-w-0">
                    <span className="ui-field__label">Поиск</span>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        className="ui-input pl-9"
                        placeholder="Имя участника или группа..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                  </label>
                </div>

                <label className="ui-field min-w-0 lg:w-56">
                  <span className="ui-field__label">Группа</span>
                  <select
                    className="ui-input"
                    value={tableGroupFilter}
                    onChange={(e) => setTableGroupFilter(e.target.value)}
                  >
                    <option value="">Все группы</option>
                    {tableGroups.map((group) => (
                      <option key={group} value={group}>
                        {group}
                      </option>
                    ))}
                  </select>
                </label>

                {hasTableFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setSearch("");
                      setTableGroupFilter("");
                    }}
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Сбросить</span>
                  </Button>
                )}
              </div>
            </Card>

            <Card className="p-3 sm:p-5">
              <DataTable
                columns={[
                  { key: "participant", title: "Участник" },
                  { key: "group", title: "Группа" },
                  {
                    key: "score",
                    title: "Баллы",
                    render: (row) => <span className="font-medium tabular-nums">{row.score}</span>,
                  },
                  {
                    key: "solved",
                    title: "Решено",
                    render: (row) => <span className="tabular-nums">{row.solved}</span>,
                  },
                  {
                    key: "attempts",
                    title: "Попытки",
                    render: (row) => <span className="tabular-nums">{row.attempts}</span>,
                  },
                ]}
                rows={filteredRows}
                getRowKey={(row, idx) => row.studentId ?? `${row.participant}-${idx}`}
                emptyLabel={
                  hasTableFilters
                    ? "По заданным фильтрам участники не найдены"
                    : "Пока нет данных о прогрессе"
                }
              />
            </Card>
          </>
        )}
      </section>
    </div>
  );
};
