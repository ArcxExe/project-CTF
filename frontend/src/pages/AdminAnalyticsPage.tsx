import { useState, useEffect, useMemo, useRef } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { Card } from "@/shared/ui/Card/Card";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { Loader } from "@/shared/ui/Loader/Loader";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  analyticsApi,
  AnalyticsSummary,
  CtfCompetitionAnalyticsResponse,
  StudentAnalytics,
  TaskAnalytics,
  StudentTestAnalytics,
  StudentChallengeAnalytics,
} from "@/shared/api/services/analytics";
import { CtfCompetitionAnalyticsCard } from "@/features/analytics/ui/CtfCompetitionAnalyticsCard";
import { formatDateTime, formatDuration } from "@/shared/lib/formatDuration";
import { useUrlSearchQuery } from "@/shared/lib/useUrlSearchQuery";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import { DEFAULT_CTF_NORM, formatCtfNormRange } from "@/shared/api/services/gradingSettings";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";

const normalizeSearchText = (value?: string | null) =>
  (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

const findMatchingStudent = (
  students: StudentAnalytics[],
  query: string,
): StudentAnalytics | null => {
  const normalized = normalizeSearchText(query);
  if (!normalized) return null;

  return (
    students.find(
      (s) =>
        normalizeSearchText(s.fio) === normalized ||
        normalizeSearchText(s.fullName) === normalized,
    ) ??
    students.find(
      (s) =>
        normalizeSearchText(s.fio).includes(normalized) ||
        normalizeSearchText(s.fullName).includes(normalized),
    ) ??
    null
  );
};

export const AdminAnalyticsPage = () => {
  const { push } = useToastStore();
  const urlSearch = useUrlSearchQuery("search");
  const prevUrlSearchRef = useRef(urlSearch);
  const appliedUrlSearchRef = useRef<string | null>(null);
  const [flows, setFlows] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);

  const [selectedFlowId, setSelectedFlowId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [gradebookRows, setGradebookRows] = useState<GradebookRowDto[]>([]);
  const [tasks, setTasks] = useState<TaskAnalytics[]>([]);
  const [studentTests, setStudentTests] = useState<StudentTestAnalytics[]>([]);
  const [studentChallenges, setStudentChallenges] = useState<StudentChallengeAnalytics[]>([]);
  const [ctfAnalytics, setCtfAnalytics] = useState<CtfCompetitionAnalyticsResponse | null>(null);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>("");
  const [isCtfLoading, setIsCtfLoading] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [activeSubTab, setActiveSubTab] = useState<"gradebook" | "tests" | "challenges">("gradebook");
  const [studentCtfFilterId, setStudentCtfFilterId] = useState<string>("");

  const [testSearch, setTestSearch] = useState(urlSearch);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setTestSearch(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    if (isLoading || !analytics) return;
    if (appliedUrlSearchRef.current === urlSearch) return;

    appliedUrlSearchRef.current = urlSearch;
    if (!urlSearch.trim()) return;

    const matched = findMatchingStudent(analytics.students, urlSearch);
    if (!matched) return;

    setSelectedStudentId(matched.id);
    document
      .getElementById("detailed-student-analytics")
      ?.scrollIntoView?.({ behavior: "smooth" });
  }, [analytics, isLoading, urlSearch]);

  useEffect(() => {
    void loadFilters();
  }, []);

  useEffect(() => {
    void loadData();
  }, [selectedFlowId, selectedGroupId]);

  const loadFilters = async () => {
    try {
      const [f, g] = await Promise.all([streamsApi.getAll(), groupsApi.getAll()]);
      setFlows(f);
      setGroups(g);
    } catch {
      push({ title: "Ошибка загрузки фильтров", variant: "error" });
    }
  };

  const loadData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [aData, tData, stData, scData, gbData, ctfData] = await Promise.all([
        analyticsApi.getGroupAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        analyticsApi.getTaskAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        analyticsApi.getStudentTestAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        analyticsApi.getStudentChallengeAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        gradebookApi.getGradebook(selectedGroupId || undefined, selectedFlowId || undefined).catch(() => [] as GradebookRowDto[]),
        analyticsApi
          .getCtfCompetitionAnalytics(
            selectedCompetitionId || undefined,
            selectedGroupId || undefined,
            selectedFlowId || undefined,
          )
          .catch(() => null),
      ]);
      setAnalytics(aData);
      setTasks(tData);
      setStudentTests(stData);
      setStudentChallenges(scData);
      setGradebookRows(gbData);
      setCtfAnalytics(ctfData);
      if (ctfData?.selectedCompetitionId) {
        setSelectedCompetitionId(ctfData.selectedCompetitionId);
      } else if (!ctfData?.competitions?.length) {
        setSelectedCompetitionId("");
      }

      if (aData.students.length > 0) {
        const matched =
          urlSearch && appliedUrlSearchRef.current !== urlSearch
            ? findMatchingStudent(aData.students, urlSearch)
            : null;
        if (matched) {
          setSelectedStudentId(matched.id);
        } else {
          setSelectedStudentId((prev) => {
            const exists = aData.students.some((s) => s.id === prev);
            return exists ? prev : aData.students[0].id;
          });
        }
      } else {
        setSelectedStudentId("");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Ошибка загрузки аналитики";
      setLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const filteredStudentTests = useMemo(() => {
    return studentTests.filter((st) => {
      const query = testSearch.trim().toLowerCase();
      if (!query) return true;
      return (
        st.studentName.toLowerCase().includes(query) ||
        st.testTitle.toLowerCase().includes(query) ||
        st.groupName.toLowerCase().includes(query)
      );
    });
  }, [studentTests, testSearch]);

  const selectedStudent = useMemo(() => {
    return analytics?.students.find((s) => s.id === selectedStudentId) || null;
  }, [analytics?.students, selectedStudentId]);

  const selectedStudentGradebook = useMemo(() => {
    return gradebookRows.find((r) => r.studentId === selectedStudentId) || null;
  }, [gradebookRows, selectedStudentId]);

  const selectedStudentTests = useMemo(() => {
    return studentTests.filter((t) => t.studentId === selectedStudentId);
  }, [studentTests, selectedStudentId]);

  const handleSelectCompetition = async (competitionId: string) => {
    setSelectedCompetitionId(competitionId);
    setIsCtfLoading(true);
    try {
      const ctfData = await analyticsApi.getCtfCompetitionAnalytics(
        competitionId || undefined,
        selectedGroupId || undefined,
        selectedFlowId || undefined,
      );
      setCtfAnalytics(ctfData);
      if (ctfData.selectedCompetitionId) {
        setSelectedCompetitionId(ctfData.selectedCompetitionId);
      }
    } catch {
      push({ title: "Ошибка загрузки аналитики CTF", variant: "error" });
    } finally {
      setIsCtfLoading(false);
    }
  };

  const selectedStudentChallenges = useMemo(() => {
    const byStudent = studentChallenges.filter((c) => c.studentId === selectedStudentId);
    if (!studentCtfFilterId) {
      return byStudent;
    }
    return byStudent.filter((c) => c.competitionIds?.includes(studentCtfFilterId));
  }, [studentChallenges, selectedStudentId, studentCtfFilterId]);

  const studentCtfSummaries = useMemo(() => {
    const comps = ctfAnalytics?.competitions ?? [];
    if (comps.length === 0 || !selectedStudentId) return [];
    const byStudent = studentChallenges.filter((c) => c.studentId === selectedStudentId);
    return comps.map((comp) => {
      const compTasks = byStudent.filter((c) => c.competitionIds?.includes(comp.id));
      const solvedCount = compTasks.filter((c) => c.solved).length;
      const scoreAwarded = compTasks.reduce((sum, c) => sum + (c.solved ? c.scoreAwarded : 0), 0);
      const maxScore = compTasks.reduce((sum, c) => sum + (c.maxScore || 0), 0) || comp.maxScore;
      const startTimes = compTasks
        .map((c) => (c.startedAt && c.startedAt !== "-" ? new Date(c.startedAt).getTime() : NaN))
        .filter((t) => !Number.isNaN(t));
      const solveTimes = compTasks
        .filter((c) => c.solved && c.solvedAt && c.solvedAt !== "-")
        .map((c) => new Date(c.solvedAt!).getTime())
        .filter((t) => !Number.isNaN(t));
      const earliestStart = startTimes.length > 0 ? Math.min(...startTimes) : null;
      const latestSolve = solveTimes.length > 0 ? Math.max(...solveTimes) : null;
      const durationSeconds =
        solvedCount > 0 && earliestStart != null && latestSolve != null
          ? Math.max(0, Math.floor((latestSolve - earliestStart) / 1000))
          : null;
      return {
        id: comp.id,
        title: comp.title,
        solvedCount,
        totalCount: compTasks.length || comp.totalTasksCount,
        scoreAwarded,
        maxScore,
        startedAt: earliestStart != null ? new Date(earliestStart).toISOString() : null,
        durationSeconds,
      };
    });
  }, [ctfAnalytics?.competitions, studentChallenges, selectedStudentId]);

  const maxKtScore = analytics?.metrics?.maxKtScore ?? 100;
  const maxTotalPoints = 143 + maxKtScore;
  const ctfNorm = analytics?.metrics?.ctfNorm ?? DEFAULT_CTF_NORM;
  const normInfo = formatCtfNormRange(
    analytics?.students?.length
      ? analytics.students.map((s) => s.ctfNorm)
      : [analytics?.metrics?.ctfNorm],
    ctfNorm,
  );

  const escapeCSV = (str: string | number | null | undefined) =>
    `"${String(str ?? "").replace(/"/g, '""')}"`;

  const handleExportCsv = () => {
    if (!analytics) return;

    const headers = [
      "Пара",
      "ФИО студента",
      "Группа",
      "Статус",
      "Общее ЛР (из 143)",
      "Допуск ЛР (из 8)",
      "L%",
      `Общее КТ (из ${maxKtScore})`,
      "K%",
      `Итог баллов (из ${maxTotalPoints})`,
      "Балл CTF",
      "Норматив CTF",
      "Коэфф. CTF",
      "C%",
      "Токен",
      "Посещаемость %",
      "Успеваемость (S%)",
      "Оценка",
    ];
    const rows = analytics.students.map((s) => [
      s.pairNumber ?? "",
      escapeCSV(s.fio || s.fullName),
      escapeCSV(s.groupName || ""),
      escapeCSV(s.status),
      (s.exactLabScore ?? s.labScore ?? 0).toFixed(2),
      `${s.acceptedLabsCount ?? 0}/8`,
      (s.lPercent ?? s.v1 ?? 0).toFixed(2),
      (s.ktScore ?? 0).toFixed(2),
      (s.kPercent ?? 0).toFixed(2),
      (s.totalPoints ?? s.labScore ?? 0).toFixed(2),
      s.ctfScore,
      s.ctfNorm ?? ctfNorm,
      (s.ctfCoeff ?? Math.min(s.ctfScore / (s.ctfNorm ?? ctfNorm), 1)).toFixed(2),
      (s.cPercent ?? s.v2 ?? 0).toFixed(2),
      escapeCSV(s.token || ""),
      (s.attendancePercent ?? 0).toFixed(1),
      (s.sScore ?? s.totalScore100 ?? 0).toFixed(2),
      s.numericGrade ?? (s.recommendedGrade !== "Н/Д" ? s.recommendedGrade : 2),
    ]);

    const csvContent =
      "\uFEFF" + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "Аналитика_успеваемости.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportGradebookXlsx = async () => {
    try {
      await gradebookApi.exportXlsx(selectedGroupId || undefined, selectedFlowId || undefined);
      push({ title: "Ведомость выгружена в Excel (.xlsx)", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка выгрузки XLSX",
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Аналитика с учётом лабораторных и успеваемости"
        subtitle={`Комплексная аналитика по регламенту курса: лабораторные работы (143 б., допуск 8/8), контрольные точки (КТ 1–4), практикум CTF (${normInfo.label} б.), посещаемость и итоговые оценки.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={handleExportCsv}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Экспорт аналитики (CSV)</span>
            </Button>
            <Button variant="secondary" onClick={() => void handleExportGradebookXlsx()}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Экспорт Ведомости (.xlsx)</span>
            </Button>
            <Button onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Обновить</span>
            </Button>
          </div>
        }
      />

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
          <label className="ui-field min-w-0">
            <span className="ui-field__label">Поток</span>
            <select
              className="ui-input"
              value={selectedFlowId}
              onChange={(e) => {
                setSelectedFlowId(e.target.value);
                setSelectedGroupId("");
              }}
            >
              <option value="">Все потоки</option>
              {flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <label className="ui-field min-w-0">
            <span className="ui-field__label">Группа</span>
            <select
              className="ui-input"
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
            >
              <option value="">Все группы</option>
              {groups
                .filter((g) => !selectedFlowId || g.streamId === selectedFlowId)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </Card>

      {isLoading ? (
        <Loader label="Загрузка аналитики..." />
      ) : loadError || !analytics ? (
        <ErrorState
          title="Не удалось загрузить аналитику"
          message={loadError ?? "Данные аналитики временно недоступны."}
          onRetry={() => void loadData()}
          homeTo="/admin"
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Лабораторные (ЛР 1–8)
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  {analytics.metrics.avgLabScore.toFixed(2)} / 143
                </strong>
                <Badge
                  tone="info"
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Ср. L%: {(analytics.metrics.avgLabPercent ?? 0).toFixed(1)}% | Макс:{" "}
                  {analytics.metrics.maxLabScore}
                </Badge>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Допуск по ЛР (8 из 8)
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  {(analytics.metrics.labAdmissionPercentage ?? 0).toFixed(1)}%
                </strong>
                <Badge
                  tone={(analytics.metrics.labAdmissionPercentage ?? 0) >= 70 ? "success" : "info"}
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Активных: {analytics.metrics.admissionPercentage.toFixed(0)}% (
                  {analytics.students.length} студ.)
                </Badge>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Контрольные точки (КТ 1–4)
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  {(analytics.metrics.avgKtScore ?? 0).toFixed(2)} / {maxKtScore}
                </strong>
                <Badge
                  tone="info"
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Ср. K%: {(analytics.metrics.avgKtPercent ?? 0).toFixed(1)}%
                </Badge>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Практикум CTF (норма {normInfo.label})
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  {normInfo.singleNorm != null
                    ? `${analytics.metrics.avgCtfScore.toFixed(1)} / ${normInfo.singleNorm}`
                    : `${analytics.metrics.avgCtfScore.toFixed(1)} б.`}
                </strong>
                <Badge
                  tone="info"
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Ср. C%: {(analytics.metrics.avgCtfPercent ?? 0).toFixed(1)}% | Макс:{" "}
                  {analytics.metrics.maxCtfScore}
                </Badge>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Ср. Успеваемость (S%)
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  {(analytics.metrics.avgSScore ?? 0).toFixed(2)}%
                </strong>
                <Badge
                  tone="success"
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Посещаемость (от отм.): {(analytics.metrics.avgAttendancePercent ?? 0).toFixed(1)}%
                </Badge>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Распределение оценок
                </span>
                <strong className="text-2xl font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-[28px]">
                  5: {analytics.metrics.grade5Count ?? 0} | 4: {analytics.metrics.grade4Count ?? 0} | 3:{" "}
                  {analytics.metrics.grade3Count ?? 0} | 2: {analytics.metrics.grade2Count ?? 0}
                </strong>
                <Badge
                  tone={analytics.metrics.blockedOrDisqualifiedCount > 0 ? "danger" : "neutral"}
                  className="w-fit whitespace-normal text-left leading-snug tabular-nums"
                >
                  Вне рейтинга / блок: {analytics.metrics.blockedOrDisqualifiedCount}
                </Badge>
              </div>
            </Card>
          </div>

          <Card className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-foreground sm:text-lg">
                  Сводная ведомость успеваемости студентов (по регламенту курса)
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Нажмите на ФИО студента для просмотра детальной разбивки ЛР 1–8, КТ 1–4, тестов и задач CTF.
                </p>
              </div>
              <Button onClick={handleExportCsv} className="w-full shrink-0 sm:w-auto">
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Экспорт CSV</span>
              </Button>
            </div>
            <DataTable
              columns={[
                {
                  key: "pairNumber",
                  title: "Пара",
                  render: (r: any) => <span className="tabular-nums">{r.pairNumber ?? "—"}</span>,
                },
                {
                  key: "fio",
                  title: "ФИО студента",
                  render: (r: any) => (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudentId(r.id);
                        document
                          .getElementById("detailed-student-analytics")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }}
                      className="inline-block min-h-[40px] rounded-sm text-right font-semibold text-primary underline underline-offset-2 transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0 md:text-left"
                    >
                      {r.fio || r.fullName}
                    </button>
                  ),
                },
                { key: "groupName", title: "Группа", render: (r: any) => r.groupName || "—" },
                {
                  key: "exactLabScore",
                  title: "Общее ЛР (143)",
                  render: (r: any) => (
                    <div>
                      <strong className="tabular-nums">
                        {(r.exactLabScore ?? r.labScore ?? 0).toFixed(2)}
                      </strong>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        L: {(r.lPercent ?? r.v1 ?? 0).toFixed(1)}% ({r.acceptedLabsCount ?? 0}/8 зачт.)
                      </div>
                    </div>
                  ),
                },
                {
                  key: "ktScore",
                  title: `Общее КТ (${maxKtScore})`,
                  render: (r: any) => (
                    <div>
                      <strong className="tabular-nums">{(r.ktScore ?? 0).toFixed(2)}</strong>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        K: {(r.kPercent ?? 0).toFixed(1)}%
                      </div>
                    </div>
                  ),
                },
                {
                  key: "totalPoints",
                  title: `Итог баллов (${maxTotalPoints})`,
                  render: (r: any) => (
                    <strong className="tabular-nums">
                      {(r.totalPoints ?? r.labScore ?? 0).toFixed(2)}
                    </strong>
                  ),
                },
                {
                  key: "ctfScore",
                  title: "CTF",
                  render: (r: any) => (
                    <div>
                      <strong className="tabular-nums">
                        {(r.ctfCoeff ?? Math.min(r.ctfScore / (r.ctfNorm ?? ctfNorm), 1)).toFixed(2)}
                      </strong>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {r.ctfScore} б. ({(r.cPercent ?? r.v2 ?? 0).toFixed(1)}%)
                      </div>
                    </div>
                  ),
                },
                {
                  key: "token",
                  title: "Токен",
                  render: (r: any) => (
                    <span className="font-mono text-xs">{r.token || "—"}</span>
                  ),
                },
                {
                  key: "attendancePercent",
                  title: "Посещ. (от отм.)",
                  render: (r: any) => (
                    <span
                      className="tabular-nums"
                      title="Доля присутствий от числа проведённых (отмеченных в журнале) занятий"
                    >
                      {`${(r.attendancePercent ?? 0).toFixed(1)}%`}
                    </span>
                  ),
                },
                {
                  key: "sScore",
                  title: "Успеваемость (S%)",
                  render: (r: any) => (
                    <strong className="tabular-nums">
                      {(r.sScore ?? r.totalScore100 ?? 0).toFixed(2)}
                    </strong>
                  ),
                },
                {
                  key: "numericGrade",
                  title: "Оценка",
                  render: (r: any) => {
                    const g =
                      r.numericGrade ??
                      (r.recommendedGrade !== "Н/Д" ? Number(r.recommendedGrade) : 2);
                    const tone =
                      g === 5 ? "success" : g === 4 ? "info" : g === 3 ? "neutral" : "danger";
                    return (
                      <Badge tone={tone} className="tabular-nums">
                        {g} {!r.isEligible ? "(недопуск)" : ""}
                      </Badge>
                    );
                  },
                },
              ]}
              rows={analytics.students}
            />
          </Card>

          <CtfCompetitionAnalyticsCard
            data={ctfAnalytics}
            selectedCompetitionId={selectedCompetitionId}
            onSelectCompetition={(compId) => void handleSelectCompetition(compId)}
            onSelectStudent={(studentId) => {
              setSelectedStudentId(studentId);
              setActiveSubTab("challenges");
              document
                .getElementById("detailed-student-analytics")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            isLoading={isCtfLoading}
            initialStudentSearch={urlSearch}
          />

          <Card>
            <div className="space-y-5" id="detailed-student-analytics">
              <h3 className="text-base font-semibold text-foreground sm:text-lg">
                Индивидуальная карточка успеваемости студента
              </h3>

              <label className="ui-field min-w-0 max-w-xl">
                <span className="ui-field__label">
                  Выберите студента для просмотра детальной истории
                </span>
                <select
                  className="ui-input"
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                >
                  <option value="">-- Выберите студента --</option>
                  {analytics.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fio || s.fullName} ({s.groupName || "Без группы"})
                    </option>
                  ))}
                </select>
              </label>

              {selectedStudent ? (
                <div className="space-y-5 border-t border-border pt-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <h4 className="break-words text-lg font-bold text-foreground sm:text-xl">
                        {selectedStudent.fio || selectedStudent.fullName}
                      </h4>
                      <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                        <span>Оценка по ведомости:</span>
                        <Badge tone={(selectedStudent.numericGrade ?? 2) >= 4 ? "success" : "danger"}>
                          {selectedStudent.numericGrade ?? 2}
                        </Badge>
                        <span>
                          • Допуск ЛР: {selectedStudent.acceptedLabsCount ?? 0}/8{" "}
                          {selectedStudent.isEligible
                            ? (selectedStudent.acceptedLabsCount ?? 0) < 8
                              ? "(допущен вручную)"
                              : "(допущен)"
                            : (selectedStudent.acceptedLabsCount ?? 0) === 0 &&
                                (selectedStudent.exactLabScore ?? selectedStudent.labScore) > 0
                              ? "(не допущен — зачёт не подтверждён)"
                              : "(не допущен)"}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:gap-5">
                      <div className="rounded-sm border border-border bg-muted px-3 py-2 lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                        <span className="block text-xs text-muted-foreground">Общее ЛР (143)</span>
                        <strong className="text-base font-bold text-foreground tabular-nums sm:text-lg">
                          {(selectedStudent.exactLabScore ?? selectedStudent.labScore).toFixed(2)}
                        </strong>
                      </div>
                      <div className="rounded-sm border border-border bg-muted px-3 py-2 lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                        <span className="block text-xs text-muted-foreground">
                          Общее КТ ({selectedStudent.maxKtScore ?? maxKtScore})
                        </span>
                        <strong className="text-base font-bold text-foreground tabular-nums sm:text-lg">
                          {(selectedStudent.ktScore ?? 0).toFixed(2)}
                        </strong>
                      </div>
                      <div className="rounded-sm border border-border bg-muted px-3 py-2 lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                        <span className="block text-xs text-muted-foreground">
                          Итог баллов ({selectedStudent.maxTotalPoints ?? maxTotalPoints})
                        </span>
                        <strong className="text-base font-bold text-foreground tabular-nums sm:text-lg">
                          {(selectedStudent.totalPoints ?? 0).toFixed(2)}
                        </strong>
                      </div>
                      <div className="rounded-sm border border-border bg-muted px-3 py-2 lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                        <span className="block text-xs text-muted-foreground">
                          CTF ({selectedStudent.ctfNorm ?? ctfNorm})
                        </span>
                        <strong className="text-base font-bold text-foreground tabular-nums sm:text-lg">
                          {selectedStudent.ctfScore}
                        </strong>
                      </div>
                      <div className="col-span-2 rounded-sm border border-border bg-muted px-3 py-2 sm:col-span-1 lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                        <span className="block text-xs text-muted-foreground">Успеваемость S%</span>
                        <strong className="text-base font-bold text-foreground tabular-nums sm:text-lg">
                          {(selectedStudent.sScore ?? selectedStudent.totalScore100).toFixed(2)}%
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Детализация по студенту"
                    className="flex flex-wrap gap-2 border-b border-border pb-3"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSubTab === "gradebook"}
                      onClick={() => setActiveSubTab("gradebook")}
                      className={cn(
                        "min-h-[40px] rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        activeSubTab === "gradebook"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-foreground hover:bg-surface-hover",
                      )}
                    >
                      Лабораторные ЛР 1–8 и КТ 1–4 (Ведомость)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSubTab === "tests"}
                      onClick={() => setActiveSubTab("tests")}
                      className={cn(
                        "min-h-[40px] rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        activeSubTab === "tests"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-foreground hover:bg-surface-hover",
                      )}
                    >
                      Тесты ({selectedStudentTests.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeSubTab === "challenges"}
                      onClick={() => setActiveSubTab("challenges")}
                      className={cn(
                        "min-h-[40px] rounded-sm px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        activeSubTab === "challenges"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-foreground hover:bg-surface-hover",
                      )}
                    >
                      Задания CTF ({selectedStudentChallenges.length})
                    </button>
                  </div>

                  <div>
                    {activeSubTab === "gradebook" ? (
                      selectedStudentGradebook ? (
                        <>
                          <div className="space-y-4 md:hidden">
                            <div className="space-y-2">
                              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Лабораторные работы (1–8)
                              </div>
                              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                                  const cell = selectedStudentGradebook.labs?.[n];
                                  return (
                                    <div
                                      key={n}
                                      className="rounded-sm border border-border bg-muted p-3"
                                    >
                                      <div className="text-xs font-semibold text-muted-foreground">
                                        ЛР {n}
                                      </div>
                                      <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                                        {(cell?.score ?? 0).toFixed(2)}
                                      </div>
                                      <div
                                        className={cn(
                                          "mt-0.5 text-xs tabular-nums",
                                          cell?.accepted
                                            ? "font-medium text-success"
                                            : "text-danger",
                                        )}
                                      >
                                        {cell?.accepted
                                          ? "Зачтено"
                                          : `из ${cell?.maxScore ?? 0}`}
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
                                  { label: "КТ 1", value: selectedStudentGradebook.kt1 },
                                  { label: "КТ 2", value: selectedStudentGradebook.kt2 },
                                  { label: "КТ 3", value: selectedStudentGradebook.kt3 },
                                  { label: "КТ 4", value: selectedStudentGradebook.kt4 },
                                ].map((kt) => (
                                  <div
                                    key={kt.label}
                                    className="rounded-sm border border-border bg-muted p-3"
                                  >
                                    <div className="text-xs font-semibold text-muted-foreground">
                                      {kt.label}
                                    </div>
                                    <div className="mt-1 text-base font-bold text-foreground tabular-nums">
                                      {kt.value.toFixed(2)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  Общее ЛР
                                </span>
                                <strong className="text-sm font-bold text-foreground tabular-nums">
                                  {selectedStudentGradebook.totalLab.toFixed(2)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  Общее КТ
                                </span>
                                <strong className="text-sm font-bold text-foreground tabular-nums">
                                  {selectedStudentGradebook.totalKt.toFixed(2)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  Итог баллов
                                </span>
                                <strong className="text-sm font-bold text-foreground tabular-nums">
                                  {selectedStudentGradebook.totalPoints.toFixed(2)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  CTF (коэфф.)
                                </span>
                                <strong className="text-sm font-bold text-foreground tabular-nums">
                                  {selectedStudentGradebook.ctfCoeff.toFixed(2)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  Токен
                                </span>
                                <strong className="font-mono text-sm font-semibold text-foreground">
                                  {selectedStudentGradebook.token || "—"}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between rounded-sm border border-border bg-surface px-3 py-2.5">
                                <span className="text-xs font-medium text-muted-foreground">
                                  S% / Оценка
                                </span>
                                <strong className="text-sm font-bold text-foreground tabular-nums">
                                  {selectedStudentGradebook.sScore.toFixed(2)}% /{" "}
                                  {selectedStudentGradebook.grade}
                                </strong>
                              </div>
                            </div>
                          </div>

                          <div className="hidden overflow-x-auto rounded-sm border border-border md:block">
                            <table className="w-full border-collapse text-center text-sm">
                              <thead>
                                <tr className="border-b border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                    <th key={n} className="whitespace-nowrap px-2.5 py-2.5">
                                      ЛР {n}
                                    </th>
                                  ))}
                                  <th className="whitespace-nowrap px-2.5 py-2.5">Общее ЛР</th>
                                  {[1, 2, 3, 4].map((n) => (
                                    <th key={n} className="whitespace-nowrap px-2.5 py-2.5">
                                      КТ {n}
                                    </th>
                                  ))}
                                  <th className="whitespace-nowrap px-2.5 py-2.5">Общее КТ</th>
                                  <th className="whitespace-nowrap px-2.5 py-2.5">Итог баллов</th>
                                  <th className="whitespace-nowrap px-2.5 py-2.5">CTF</th>
                                  <th className="whitespace-nowrap px-2.5 py-2.5">Токен</th>
                                  <th className="whitespace-nowrap px-2.5 py-2.5">S%</th>
                                  <th className="whitespace-nowrap px-2.5 py-2.5">Оценка</th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr className="text-foreground">
                                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                                    const cell = selectedStudentGradebook.labs?.[n];
                                    return (
                                      <td key={n} className="px-2.5 py-2.5 tabular-nums">
                                        <strong>{(cell?.score ?? 0).toFixed(2)}</strong>
                                        <div
                                          className={cn(
                                            "text-[11px]",
                                            cell?.accepted ? "text-success" : "text-danger",
                                          )}
                                        >
                                          {cell?.accepted
                                            ? "Зачтено"
                                            : `из ${cell?.maxScore ?? 0}`}
                                        </div>
                                      </td>
                                    );
                                  })}
                                  <td className="px-2.5 py-2.5 font-bold tabular-nums">
                                    {selectedStudentGradebook.totalLab.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 tabular-nums">
                                    {selectedStudentGradebook.kt1.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 tabular-nums">
                                    {selectedStudentGradebook.kt2.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 tabular-nums">
                                    {selectedStudentGradebook.kt3.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 tabular-nums">
                                    {selectedStudentGradebook.kt4.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 font-bold tabular-nums">
                                    {selectedStudentGradebook.totalKt.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 font-bold tabular-nums">
                                    {selectedStudentGradebook.totalPoints.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 tabular-nums">
                                    {selectedStudentGradebook.ctfCoeff.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 font-mono text-xs">
                                    {selectedStudentGradebook.token || "—"}
                                  </td>
                                  <td className="px-2.5 py-2.5 font-bold tabular-nums">
                                    {selectedStudentGradebook.sScore.toFixed(2)}
                                  </td>
                                  <td className="px-2.5 py-2.5 font-bold tabular-nums">
                                    {selectedStudentGradebook.grade}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Данные ведомости для выбранного студента отсутствуют.
                        </p>
                      )
                    ) : activeSubTab === "tests" ? (
                      <DataTable
                        columns={[
                          { key: "testTitle", title: "Тест" },
                          {
                            key: "status",
                            title: "Статус",
                            render: (r: any) => {
                        const toneMap: Record<string, "success" | "danger" | "info" | "warning" | "neutral"> = {
                          COMPLETED: "success",
                          PENDING_REVIEW: "warning",
                          IN_PROGRESS: "info",
                        };
                        const labelMap: Record<string, string> = {
                          COMPLETED: "Решен",
                          PENDING_REVIEW: "На проверке",
                          IN_PROGRESS: "В процессе",
                        };
                        return (
                          <Badge tone={toneMap[r.status] ?? "neutral"}>
                            {labelMap[r.status] ?? "Не приступал"}
                          </Badge>
                        );
                            },
                          },
                          {
                            key: "score",
                            title: "Баллы (%)",
                            render: (r: any) => {
                              if (r.status === "NOT_STARTED" || r.status === "PENDING_REVIEW") return "—";
                              const max = Number(r.maxScore ?? 0);
                              const pct =
                                r.percentage !== undefined
                                  ? Number(r.percentage)
                                  : max > 0
                                    ? Math.min(100, (Number(r.score ?? 0) / max) * 100)
                                    : 0;
                              return (
                                <span className="font-bold tabular-nums">
                                  {max > 0
                                    ? `${r.score} / ${max} (${pct.toFixed(1)}%)`
                                    : `${r.score} б.`}
                                </span>
                              );
                            },
                          },
                          {
                            key: "startedAt",
                            title: "Начало",
                            render: (r: any) => (
                              <span className="tabular-nums">
                                {formatDateTime(r.startedAt)}
                              </span>
                            ),
                          },
                          {
                            key: "completedAt",
                            title: "Завершение",
                            render: (r: any) => (
                              <span className="tabular-nums">
                                {formatDateTime(r.completedAt)}
                              </span>
                            ),
                          },
                          {
                            key: "durationSeconds",
                            title: "Потрачено времени",
                            render: (r: any) => (
                              <span className="font-medium tabular-nums">
                                {r.status === "IN_PROGRESS" && r.durationSeconds != null
                                  ? `${formatDuration(r.durationSeconds)} (идёт)`
                                  : formatDuration(r.durationSeconds)}
                              </span>
                            ),
                          },
                        ]}
                        rows={selectedStudentTests}
                      />
                    ) : (
                      <div className="space-y-4">
                        {studentCtfSummaries.length > 0 && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              {studentCtfSummaries.map((comp) => {
                                const isActiveFilter = studentCtfFilterId === comp.id;
                                return (
                                  <button
                                    key={comp.id}
                                    type="button"
                                    onClick={() =>
                                      setStudentCtfFilterId((prev) =>
                                        prev === comp.id ? "" : comp.id,
                                      )
                                    }
                                    className={cn(
                                      "rounded-sm border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                      isActiveFilter
                                        ? "border-primary bg-primary/5"
                                        : "border-border bg-muted hover:border-primary/60",
                                    )}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="text-sm font-semibold text-foreground">
                                        {comp.title}
                                      </span>
                                      <Badge
                                        tone={
                                          comp.solvedCount > 0 && comp.solvedCount >= comp.totalCount
                                            ? "success"
                                            : comp.solvedCount > 0
                                              ? "info"
                                              : "neutral"
                                        }
                                        className="tabular-nums"
                                      >
                                        {comp.solvedCount}/{comp.totalCount}
                                      </Badge>
                                    </div>
                                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                      <span>
                                        Баллы: {comp.scoreAwarded} / {comp.maxScore}
                                      </span>
                                      <span>Потрачено: {formatDuration(comp.durationSeconds)}</span>
                                    </div>
                                    {comp.startedAt && (
                                      <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                                        Начало: {formatDateTime(comp.startedAt)}
                                      </div>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="ui-field min-w-0 max-w-xs">
                                <span className="ui-field__label">Фильтр по CTF</span>
                                <select
                                  aria-label="Фильтр задач студента по CTF"
                                  className="ui-input"
                                  value={studentCtfFilterId}
                                  onChange={(e) => setStudentCtfFilterId(e.target.value)}
                                >
                                  <option value="">Все соревнования CTF</option>
                                  {studentCtfSummaries.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.title}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                          </div>
                        )}

                        <DataTable
                          columns={[
                            { key: "challengeName", title: "Задание" },
                            {
                              key: "competitionTitles",
                              title: "CTF",
                              render: (r: any) =>
                                r.competitionTitles?.length
                                  ? r.competitionTitles.join(", ")
                                  : "—",
                            },
                            { key: "category", title: "Категория" },
                            {
                              key: "maxScore",
                              title: "Макс. балл",
                              render: (r: any) => <span className="tabular-nums">{r.maxScore}</span>,
                            },
                            {
                              key: "solved",
                              title: "Статус",
                              render: (r: any) => (
                                <Badge
                                  tone={
                                    r.solved
                                      ? "success"
                                      : r.attemptsCount > 0
                                        ? "info"
                                        : "neutral"
                                  }
                                >
                                  {r.solved
                                    ? "Решено"
                                    : r.attemptsCount > 0
                                      ? "Есть попытки"
                                      : "Не приступал"}
                                </Badge>
                              ),
                            },
                            {
                              key: "scoreAwarded",
                              title: "Получено баллов",
                              render: (r: any) => (
                                <span className="tabular-nums">
                                  {r.solved ? r.scoreAwarded : "—"}
                                </span>
                              ),
                            },
                            {
                              key: "attemptsCount",
                              title: "Попыток",
                              render: (r: any) => (
                                <span className="tabular-nums">{r.attemptsCount}</span>
                              ),
                            },
                            {
                              key: "startedAt",
                              title: "Начало",
                              render: (r: any) => (
                                <span className="tabular-nums">
                                  {formatDateTime(r.startedAt)}
                                </span>
                              ),
                            },
                            {
                              key: "solvedAt",
                              title: "Решение",
                              render: (r: any) => (
                                <span className="tabular-nums">
                                  {formatDateTime(r.solvedAt)}
                                </span>
                              ),
                            },
                            {
                              key: "durationSeconds",
                              title: "Потрачено времени",
                              render: (r: any) => (
                                <span className="font-medium tabular-nums">
                                  {formatDuration(r.durationSeconds)}
                                </span>
                              ),
                            },
                          ]}
                          rows={selectedStudentChallenges}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  Студент не выбран или список студентов пуст.
                </div>
              )}
            </div>
          </Card>

          <Card className="space-y-4">
            <h3 className="text-base font-semibold text-foreground sm:text-lg">
              Игровая аналитика (По задачам CTF)
            </h3>
            <DataTable
              columns={[
                { key: "challengeName", title: "Задание" },
                {
                  key: "solvePercentage",
                  title: "% Решаемости",
                  render: (r: any) => (
                    <span className="tabular-nums">{r.solvePercentage.toFixed(1)}%</span>
                  ),
                },
                { key: "firstBloodStudentName", title: "First Blood (Студент)" },
                {
                  key: "firstBloodTime",
                  title: "Время FB",
                  render: (r: any) => (
                    <span className="tabular-nums">
                      {r.firstBloodTime !== "-"
                        ? new Date(r.firstBloodTime).toLocaleString("ru-RU")
                        : "-"}
                    </span>
                  ),
                },
                {
                  key: "incorrectAttempts",
                  title: "Неверных попыток",
                  render: (r: any) => (
                    <span className="tabular-nums">{r.incorrectAttempts}</span>
                  ),
                },
              ]}
              rows={tasks}
            />
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-base font-semibold text-foreground sm:text-lg">
                Прохождение тестов и КТ студентами
              </h3>
              <div className="relative w-full min-w-0 sm:max-w-[300px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  aria-label="Поиск по студенту или тесту"
                  className="ui-input pl-9"
                  placeholder="Поиск по студенту или тесту..."
                  value={testSearch}
                  onChange={(e) => setTestSearch(e.target.value)}
                />
              </div>
            </div>
            <DataTable
              columns={[
                { key: "studentName", title: "Студент" },
                { key: "groupName", title: "Группа" },
                { key: "testTitle", title: "Тест / КТ" },
                {
                  key: "status",
                  title: "Статус",
                  render: (r: any) => {
                    let tone: "success" | "danger" | "info" | "warning" | "neutral" = "neutral";
                    let label = "Не приступал";
                    if (r.status === "COMPLETED") {
                      tone = "success";
                      label = "Решен";
                    } else if (r.status === "PENDING_REVIEW") {
                      tone = "warning";
                      label = "На проверке";
                    } else if (r.status === "IN_PROGRESS") {
                      tone = "info";
                      label = "В процессе";
                    }
                    return <Badge tone={tone}>{label}</Badge>;
                  },
                },
                {
                  key: "score",
                  title: "Баллы (%)",
                  render: (r: any) => {
                    if (r.status === "NOT_STARTED" || r.status === "PENDING_REVIEW") return "—";
                    const max = Number(r.maxScore ?? 0);
                    const pct =
                      r.percentage !== undefined
                        ? Number(r.percentage)
                        : max > 0
                          ? Math.min(100, (Number(r.score ?? 0) / max) * 100)
                          : 0;
                    return (
                      <span className="font-bold tabular-nums">
                        {max > 0 ? `${r.score} / ${max} (${pct.toFixed(1)}%)` : `${r.score} б.`}
                      </span>
                    );
                  },
                },
                {
                  key: "startedAt",
                  title: "Начало",
                  render: (r: any) => (
                    <span className="tabular-nums">{formatDateTime(r.startedAt)}</span>
                  ),
                },
                {
                  key: "completedAt",
                  title: "Завершение",
                  render: (r: any) => (
                    <span className="tabular-nums">{formatDateTime(r.completedAt)}</span>
                  ),
                },
                {
                  key: "durationSeconds",
                  title: "Потрачено времени",
                  render: (r: any) => (
                    <span className="font-medium tabular-nums">
                      {r.status === "IN_PROGRESS" && r.durationSeconds != null
                        ? `${formatDuration(r.durationSeconds)} (идёт)`
                        : formatDuration(r.durationSeconds)}
                    </span>
                  ),
                },
              ]}
              rows={filteredStudentTests}
            />
          </Card>
        </>
      )}
    </div>
  );
};
