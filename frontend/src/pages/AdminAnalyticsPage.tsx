import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { ChevronDown, FileSpreadsheet, FileText, RefreshCw, Search } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { Loader } from "@/shared/ui/Loader/Loader";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  analyticsApi,
  type AnalyticsSummary,
  type CtfCompetitionAnalyticsResponse,
  type StudentAnalytics,
  type StudentTestAnalytics,
  type StudentChallengeAnalytics,
} from "@/shared/api/services/analytics";
import { AnalyticsKpiGrid } from "@/features/analytics/ui/AnalyticsKpiGrid";
import { CtfCompetitionAnalyticsCard } from "@/features/analytics/ui/CtfCompetitionAnalyticsCard";
import {
  StudentAnalyticsDrawer,
  type DrawerSubTab,
} from "@/features/analytics/ui/StudentAnalyticsDrawer";
import "@/features/analytics/ui/adminAnalytics.css";
import { formatDateTime, formatDuration } from "@/shared/lib/formatDuration";
import { useUrlSearchQuery } from "@/shared/lib/useUrlSearchQuery";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import { DEFAULT_CTF_NORM, formatCtfNormRange } from "@/shared/api/services/gradingSettings";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";

type MainTab = "summary" | "ctf" | "tests";
type AdmitFilter = "all" | "eligible" | "ineligible";
type SummarySort = "perf" | "fio" | "pair";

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

const getTestStatusMeta = (status: StudentTestAnalytics["status"]) => {
  switch (status) {
    case "COMPLETED":
      return { cls: "ok", label: "Решён" };
    case "PENDING_REVIEW":
      return { cls: "warn", label: "На проверке" };
    case "IN_PROGRESS":
      return { cls: "info", label: "В процессе" };
    default:
      return { cls: "muted", label: "Не приступал" };
  }
};

export const AdminAnalyticsPage = () => {
  const { push } = useToastStore();
  const urlSearch = useUrlSearchQuery("search");
  const prevUrlSearchRef = useRef(urlSearch);
  const appliedUrlSearchRef = useRef<string | null>(null);
  const exportWrapRef = useRef<HTMLDivElement>(null);

  const [flows, setFlows] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);

  const [selectedFlowId, setSelectedFlowId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [gradebookRows, setGradebookRows] = useState<GradebookRowDto[]>([]);
  const [studentTests, setStudentTests] = useState<StudentTestAnalytics[]>([]);
  const [studentChallenges, setStudentChallenges] = useState<StudentChallengeAnalytics[]>([]);
  const [ctfAnalytics, setCtfAnalytics] = useState<CtfCompetitionAnalyticsResponse | null>(null);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>("");
  const [isCtfLoading, setIsCtfLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<MainTab>("summary");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Summary tab controls
  const [summarySearch, setSummarySearch] = useState(urlSearch);
  const [admitFilter, setAdmitFilter] = useState<AdmitFilter>("all");
  const [summarySort, setSummarySort] = useState<SummarySort>("perf");

  // Tests tab controls
  const [testSearch, setTestSearch] = useState(urlSearch);
  const [hideInactiveTests, setHideInactiveTests] = useState(true);

  // Drawer state
  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerSubTab>("gradebook");
  const [studentCtfFilterId, setStudentCtfFilterId] = useState<string>("");

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setTestSearch(urlSearch);
      setSummarySearch(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    if (isLoading || !analytics) return;
    if (appliedUrlSearchRef.current === urlSearch) return;

    appliedUrlSearchRef.current = urlSearch;
    if (!urlSearch.trim()) return;

    const matched = findMatchingStudent(analytics.students, urlSearch);
    if (!matched) return;

    setDrawerStudentId(matched.id);
    setDrawerTab("gradebook");
  }, [analytics, isLoading, urlSearch]);

  useEffect(() => {
    void loadFilters();
  }, []);

  useEffect(() => {
    void loadData(false);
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

  const loadData = async (keepCompetitionId = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [aData, stData, scData, gbData, ctfData] = await Promise.all([
        analyticsApi.getGroupAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        analyticsApi.getStudentTestAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        analyticsApi.getStudentChallengeAnalytics(selectedGroupId || undefined, selectedFlowId || undefined),
        gradebookApi
          .getGradebook(selectedGroupId || undefined, selectedFlowId || undefined)
          .catch(() => [] as GradebookRowDto[]),
        analyticsApi
          .getCtfCompetitionAnalytics(
            keepCompetitionId ? selectedCompetitionId || undefined : undefined,
            selectedGroupId || undefined,
            selectedFlowId || undefined,
          )
          .catch(() => null),
      ]);
      setAnalytics(aData);
      setStudentTests(stData);
      setStudentChallenges(scData);
      setGradebookRows(gbData);
      setCtfAnalytics(ctfData);
      setSelectedCompetitionId(ctfData?.selectedCompetitionId ?? "");

      if (aData.students.length > 0) {
        const matched =
          urlSearch && appliedUrlSearchRef.current !== urlSearch
            ? findMatchingStudent(aData.students, urlSearch)
            : null;
        if (matched) {
          setDrawerStudentId(matched.id);
        } else {
          setDrawerStudentId((prev) => {
            if (!prev) return null;
            return aData.students.some((s) => s.id === prev) ? prev : null;
          });
        }
      } else {
        setDrawerStudentId(null);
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

  const openStudentDrawer = useCallback((studentId: string, tab: DrawerSubTab = "gradebook") => {
    setDrawerStudentId(studentId);
    setDrawerTab(tab);
  }, []);

  const closeStudentDrawer = useCallback(() => {
    setDrawerStudentId(null);
  }, []);

  useEffect(() => {
    setStudentCtfFilterId("");
  }, [drawerStudentId]);

  const sortedSummaryStudents = useMemo(() => {
    const base = analytics?.students ?? [];
    const q = summarySearch.trim().toLowerCase();
    const filtered = base.filter((s) => {
      if (admitFilter === "eligible" && !s.isEligible) return false;
      if (admitFilter === "ineligible" && s.isEligible) return false;
      if (q) {
        const fio = (s.fio || s.fullName || "").toLowerCase();
        const grp = (s.groupName || "").toLowerCase();
        if (!fio.includes(q) && !grp.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (summarySort === "fio") {
        return (a.fio || a.fullName).localeCompare(b.fio || b.fullName, "ru");
      }
      if (summarySort === "pair") {
        const pa = a.pairNumber ?? Number.MAX_SAFE_INTEGER;
        const pb = b.pairNumber ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return (a.fio || a.fullName).localeCompare(b.fio || b.fullName, "ru");
      }
      const sa = a.sScore ?? a.totalScore100 ?? 0;
      const sb = b.sScore ?? b.totalScore100 ?? 0;
      return sb - sa;
    });
  }, [analytics?.students, summarySearch, admitFilter, summarySort]);

  const searchFilteredTests = useMemo(() => {
    const query = testSearch.trim().toLowerCase();
    return studentTests.filter((st) => {
      if (!query) return true;
      return (
        st.studentName.toLowerCase().includes(query) ||
        st.testTitle.toLowerCase().includes(query) ||
        st.groupName.toLowerCase().includes(query)
      );
    });
  }, [studentTests, testSearch]);

  const inactiveTestsCount = useMemo(
    () => searchFilteredTests.filter((t) => t.status === "NOT_STARTED").length,
    [searchFilteredTests],
  );

  const visibleTests = useMemo(() => {
    if (!hideInactiveTests) return searchFilteredTests;
    return searchFilteredTests.filter((t) => t.status !== "NOT_STARTED");
  }, [searchFilteredTests, hideInactiveTests]);

  const ctfCompetitionsCount = ctfAnalytics?.competitions?.length ?? 0;
  const selectedGroupName = useMemo(
    () => groups.find((g) => g.id === selectedGroupId)?.name ?? null,
    [groups, selectedGroupId],
  );
  const selectedFlowName = useMemo(
    () => flows.find((f) => f.id === selectedFlowId)?.name ?? null,
    [flows, selectedFlowId],
  );
  const activeTestsCount = useMemo(
    () => studentTests.filter((t) => t.status !== "NOT_STARTED").length,
    [studentTests],
  );

  const selectedStudent = useMemo(() => {
    if (!drawerStudentId) return null;
    return analytics?.students.find((s) => s.id === drawerStudentId) || null;
  }, [analytics?.students, drawerStudentId]);

  const navStudentsList = useMemo(() => {
    if (drawerStudentId && sortedSummaryStudents.some((s) => s.id === drawerStudentId)) {
      return sortedSummaryStudents;
    }
    return analytics?.students ?? [];
  }, [analytics?.students, drawerStudentId, sortedSummaryStudents]);

  const handlePrevStudent = useCallback(() => {
    if (!drawerStudentId || navStudentsList.length <= 1) return;
    const idx = navStudentsList.findIndex((s) => s.id === drawerStudentId);
    const nextIdx = (idx - 1 + navStudentsList.length) % navStudentsList.length;
    setDrawerStudentId(navStudentsList[nextIdx].id);
  }, [drawerStudentId, navStudentsList]);

  const handleNextStudent = useCallback(() => {
    if (!drawerStudentId || navStudentsList.length <= 1) return;
    const idx = navStudentsList.findIndex((s) => s.id === drawerStudentId);
    const nextIdx = (idx + 1) % navStudentsList.length;
    setDrawerStudentId(navStudentsList[nextIdx].id);
  }, [drawerStudentId, navStudentsList]);

  const selectedStudentGradebook = useMemo(() => {
    if (!drawerStudentId) return null;
    return gradebookRows.find((r) => r.studentId === drawerStudentId) || null;
  }, [gradebookRows, drawerStudentId]);

  const selectedStudentTests = useMemo(() => {
    if (!drawerStudentId) return [];
    return studentTests.filter((t) => t.studentId === drawerStudentId);
  }, [studentTests, drawerStudentId]);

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
    if (!drawerStudentId) return [];
    const byStudent = studentChallenges.filter((c) => c.studentId === drawerStudentId);
    if (!studentCtfFilterId) {
      return byStudent;
    }
    return byStudent.filter((c) => c.competitionIds?.includes(studentCtfFilterId));
  }, [studentChallenges, drawerStudentId, studentCtfFilterId]);

  const studentCtfSummaries = useMemo(() => {
    const comps = ctfAnalytics?.competitions ?? [];
    if (comps.length === 0 || !drawerStudentId) return [];
    const byStudent = studentChallenges.filter((c) => c.studentId === drawerStudentId);
    const accessibleIds = Array.isArray(selectedStudent?.accessibleCompetitionIds)
      ? new Set(selectedStudent.accessibleCompetitionIds)
      : null;
    return comps
      .map((comp) => {
        const compTasks = byStudent.filter((c) => c.competitionIds?.includes(comp.id));
        if (accessibleIds) {
          if (!accessibleIds.has(comp.id) && compTasks.length === 0) {
            return null;
          }
        } else if (compTasks.length === 0) {
          return null;
        }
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
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [ctfAnalytics?.competitions, studentChallenges, drawerStudentId, selectedStudent?.accessibleCompetitionIds]);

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
    setExportMenuOpen(false);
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
    setExportMenuOpen(false);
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
    <div className="an-page">
      <PageHeader
        title="Аналитика с учётом лабораторных и успеваемости"
        subtitle={`Комплексная сводка: лабораторные ЛР 1–8 (143 б., допуск 8/8), КТ 1–4, практикум CTF (${normInfo.label} б.), посещаемость и итоговые оценки.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="an-dropdown-wrap" ref={exportWrapRef}>
              <button
                type="button"
                className="an-btn-ghost"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((prev) => !prev)}
              >
                <span>Экспорт</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
              {exportMenuOpen && (
                <div className="an-dropdown-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="an-dropdown-item"
                    onClick={() => void handleExportGradebookXlsx()}
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Экспорт Ведомости (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="an-dropdown-item"
                    onClick={handleExportCsv}
                  >
                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Экспорт аналитики (CSV)</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="an-btn-primary"
              onClick={() => void loadData(true)}
              disabled={isLoading}
            >
              <RefreshCw
                className={cn("h-4 w-4 shrink-0", isLoading && "animate-spin")}
                aria-hidden="true"
              />
              <span>Обновить</span>
            </button>
          </div>
        }
      />

      <div className="an-filter-strip">
        <div className="an-filter-left">
          <select
            aria-label="Поток"
            className="an-select-box"
            value={selectedFlowId}
            onChange={(e) => {
              setSelectedFlowId(e.target.value);
              setSelectedGroupId("");
              setSelectedCompetitionId("");
            }}
          >
            <option value="">Поток: Все потоки</option>
            {flows.map((f) => (
              <option key={f.id} value={f.id}>
                Поток: {f.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Группа"
            className="an-select-box"
            value={selectedGroupId}
            onChange={(e) => {
              setSelectedGroupId(e.target.value);
              setSelectedCompetitionId("");
            }}
          >
            <option value="">Группа: Все группы</option>
            {groups
              .filter((g) => !selectedFlowId || g.streamId === selectedFlowId)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  Группа: {g.name}
                </option>
              ))}
          </select>
        </div>

        <span className="an-filter-hint">
          Нажмите на любого студента в таблице для детальной карточки →
        </span>
      </div>

      {isLoading ? (
        <Loader label="Загрузка аналитики..." />
      ) : loadError || !analytics ? (
        <ErrorState
          title="Не удалось загрузить аналитику"
          message={loadError ?? "Данные аналитики временно недоступны."}
          onRetry={() => void loadData(true)}
          homeTo="/admin"
        />
      ) : (
        <>
          <AnalyticsKpiGrid
            analytics={analytics}
            maxKtScore={maxKtScore}
            normInfo={normInfo}
          />

          <nav className="an-main-tabs" aria-label="Разделы аналитики">
            <div className="an-tab-list" role="tablist" aria-label="Вкладки аналитики">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "summary"}
                className={cn("an-tab-item", activeTab === "summary" && "active")}
                onClick={() => setActiveTab("summary")}
              >
                <span>Сводная ведомость</span>
                <span className="an-tab-cnt">{sortedSummaryStudents.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ctf"}
                className={cn("an-tab-item", activeTab === "ctf" && "active")}
                onClick={() => setActiveTab("ctf")}
              >
                <span>CTF-соревнования и First Blood</span>
                <span className="an-tab-cnt">{ctfCompetitionsCount} CTF</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tests"}
                className={cn("an-tab-item", activeTab === "tests" && "active")}
                onClick={() => setActiveTab("tests")}
              >
                <span>Тесты и КТ</span>
                <span className="an-tab-cnt">
                  {activeTestsCount} / {studentTests.length}
                </span>
              </button>
            </div>
          </nav>

          {activeTab === "summary" && (
            <section className="an-panel" aria-label="Сводная ведомость успеваемости">
              <div className="an-panel-toolbar">
                <div className="an-pt-left">
                  <div className="an-search-wrap">
                    <Search className="an-search-icon" aria-hidden="true" />
                    <input
                      aria-label="Поиск по ФИО"
                      className="an-search-input"
                      placeholder="Поиск по ФИО..."
                      value={summarySearch}
                      onChange={(e) => setSummarySearch(e.target.value)}
                    />
                  </div>

                  <div className="an-seg-pills" role="group" aria-label="Фильтр по допуску">
                    <button
                      type="button"
                      className={cn("an-seg-pill", admitFilter === "all" && "active")}
                      aria-pressed={admitFilter === "all"}
                      onClick={() => setAdmitFilter("all")}
                    >
                      Все
                    </button>
                    <button
                      type="button"
                      className={cn("an-seg-pill", admitFilter === "eligible" && "active")}
                      aria-pressed={admitFilter === "eligible"}
                      onClick={() => setAdmitFilter("eligible")}
                    >
                      С допуском
                    </button>
                    <button
                      type="button"
                      className={cn("an-seg-pill", admitFilter === "ineligible" && "active")}
                      aria-pressed={admitFilter === "ineligible"}
                      onClick={() => setAdmitFilter("ineligible")}
                    >
                      Недопуск
                    </button>
                  </div>
                </div>

                <div className="an-pt-right">
                  <select
                    aria-label="Сортировка ведомости"
                    className="an-select-box an-select-box--sm"
                    value={summarySort}
                    onChange={(e) => setSummarySort(e.target.value as SummarySort)}
                  >
                    <option value="perf">Сортировка: По рейтингу ↓</option>
                    <option value="fio">Сортировка: По ФИО</option>
                    <option value="pair">Сортировка: По паре</option>
                  </select>
                </div>
              </div>

              {sortedSummaryStudents.length === 0 ? (
                <div className="an-empty-state">Студенты не найдены по текущим фильтрам.</div>
              ) : (
                <div className="an-table-wrap">
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th className="c" style={{ width: 64 }}>
                          Пара
                        </th>
                        <th>ФИО студента</th>
                        <th>Группа</th>
                        <th className="r">Общее ЛР (143)</th>
                        <th className="r">Общее КТ ({maxKtScore})</th>
                        <th className="r">Итог ({maxTotalPoints})</th>
                        <th className="r">CTF</th>
                        <th>Токен</th>
                        <th className="r">Посещ.</th>
                        <th className="r">Успеваемость (S%)</th>
                        <th className="c">Оценка</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedSummaryStudents.map((r) => {
                        const labVal = r.exactLabScore ?? r.labScore ?? 0;
                        const ktVal = r.ktScore ?? 0;
                        const totalVal = r.totalPoints ?? r.labScore ?? 0;
                        const ctfCoeff =
                          r.ctfCoeff ?? Math.min(r.ctfScore / (r.ctfNorm ?? ctfNorm), 1);
                        const attVal = r.attendancePercent ?? 0;
                        const sVal = r.sScore ?? r.totalScore100 ?? 0;
                        const g =
                          r.numericGrade ??
                          (r.recommendedGrade !== "Н/Д" ? Number(r.recommendedGrade) : 2);
                        const barColor =
                          sVal >= 65
                            ? "var(--an-green)"
                            : sVal >= 40
                              ? "var(--an-amber)"
                              : "var(--an-red)";
                        const gradeCls =
                          g === 5 ? "ok" : g === 4 ? "info" : g === 3 ? "warn" : "bad";

                        return (
                          <tr
                            key={r.id}
                            className="an-row-clickable"
                            onClick={() => openStudentDrawer(r.id, "gradebook")}
                          >
                            <td className="c" style={{ color: "var(--an-text-muted)" }}>
                              {r.pairNumber ?? "—"}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="an-stu-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStudentDrawer(r.id, "gradebook");
                                }}
                              >
                                <span>{r.fio || r.fullName}</span>
                                <span className="an-stu-chevron" aria-hidden="true">
                                  →
                                </span>
                              </button>
                            </td>
                            <td style={{ color: "var(--an-text-sec)" }}>
                              {r.groupName || "—"}
                            </td>
                            <td className="r">
                              <div className={cn("an-num-main", labVal === 0 && "an-num-zero")}>
                                {labVal.toFixed(2)}
                              </div>
                              <div className="an-num-sub">
                                {r.acceptedLabsCount ?? 0}/8 зачт.
                              </div>
                            </td>
                            <td className="r">
                              <div className={cn("an-num-main", ktVal === 0 && "an-num-zero")}>
                                {ktVal.toFixed(2)}
                              </div>
                              <div className="an-num-sub">
                                {(r.kPercent ?? 0).toFixed(1)}%
                              </div>
                            </td>
                            <td className="r">
                              <span
                                className={cn("an-num-main", totalVal === 0 && "an-num-zero")}
                              >
                                {totalVal.toFixed(2)}
                              </span>
                            </td>
                            <td className="r">
                              <div
                                className={cn("an-num-main", ctfCoeff === 0 && "an-num-zero")}
                              >
                                {ctfCoeff.toFixed(2)}
                              </div>
                              {r.ctfScore > 0 && (
                                <div className="an-num-sub">{r.ctfScore} б.</div>
                              )}
                            </td>
                            <td
                              className="font-mono text-xs"
                              style={{ color: "var(--an-text-sec)" }}
                            >
                              {r.token || "—"}
                            </td>
                            <td
                              className="r"
                              title="Доля присутствий от числа проведённых (отмеченных в журнале) занятий"
                            >
                              <span
                                className={cn("an-num-main", attVal === 0 && "an-num-zero")}
                              >
                                {attVal.toFixed(1)}%
                              </span>
                            </td>
                            <td className="r">
                              <div className="an-perf-cell">
                                <span
                                  className={cn("an-num-main", sVal === 0 && "an-num-zero")}
                                >
                                  {sVal.toFixed(2)}%
                                </span>
                                <div className="an-mini-bar" aria-hidden="true">
                                  <div
                                    className="an-mini-bar-fill"
                                    style={{
                                      width: `${Math.max(0, Math.min(100, sVal))}%`,
                                      background: barColor,
                                    }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="c">
                              <span className={cn("an-badge", gradeCls)}>
                                {g}
                                {!r.isEligible ? " · недопуск" : ""}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === "ctf" && (
            <CtfCompetitionAnalyticsCard
              data={ctfAnalytics}
              selectedCompetitionId={selectedCompetitionId}
              onSelectCompetition={(compId) => void handleSelectCompetition(compId)}
              onSelectStudent={(studentId) => openStudentDrawer(studentId, "challenges")}
              isLoading={isCtfLoading}
              initialStudentSearch={urlSearch}
              hasActiveScopeFilter={Boolean(selectedGroupId || selectedFlowId)}
              selectedGroupName={selectedGroupName}
              selectedFlowName={selectedFlowName}
              onResetScopeFilter={() => {
                setSelectedFlowId("");
                setSelectedGroupId("");
                setSelectedCompetitionId("");
              }}
            />
          )}

          {activeTab === "tests" && (
            <section className="an-panel" aria-label="Прохождение тестов и КТ студентами">
              <div className="an-panel-toolbar">
                <div className="an-pt-left">
                  <div className="an-search-wrap">
                    <Search className="an-search-icon" aria-hidden="true" />
                    <input
                      aria-label="Поиск по студенту или тесту"
                      className="an-search-input"
                      placeholder="Поиск по студенту или тесту..."
                      value={testSearch}
                      onChange={(e) => setTestSearch(e.target.value)}
                    />
                  </div>
                </div>
                <div className="an-pt-right">
                  <label className="an-switch-label">
                    <input
                      type="checkbox"
                      checked={hideInactiveTests}
                      onChange={(e) => setHideInactiveTests(e.target.checked)}
                    />
                    <span>Скрыть не приступавших ({inactiveTestsCount})</span>
                  </label>
                </div>
              </div>

              {visibleTests.length === 0 ? (
                <div className="an-empty-state">
                  {hideInactiveTests && inactiveTestsCount > 0 ? (
                    <>
                      <span>Нет записей с активностью по текущим фильтрам.</span>
                      <button
                        type="button"
                        className="an-btn-ghost"
                        onClick={() => setHideInactiveTests(false)}
                      >
                        Показать всех ({inactiveTestsCount})
                      </button>
                    </>
                  ) : (
                    <span>Записи по тестам и КТ не найдены.</span>
                  )}
                </div>
              ) : (
                <div className="an-table-wrap">
                  <table className="an-table">
                    <thead>
                      <tr>
                        <th>Студент</th>
                        <th>Группа</th>
                        <th>Тест / КТ</th>
                        <th>Статус</th>
                        <th className="r">Баллы (%)</th>
                        <th>Начало</th>
                        <th>Завершение</th>
                        <th className="r">Время</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTests.map((t) => {
                        const meta = getTestStatusMeta(t.status);
                        const max = Number(t.maxScore ?? 0);
                        const pct =
                          t.percentage !== undefined
                            ? Number(t.percentage)
                            : max > 0
                              ? Math.min(100, (Number(t.score ?? 0) / max) * 100)
                              : 0;
                        const isDash =
                          t.status === "NOT_STARTED" || t.status === "PENDING_REVIEW";
                        return (
                          <tr
                            key={`${t.studentId}-${t.testId}`}
                            className="an-row-clickable"
                            onClick={() => openStudentDrawer(t.studentId, "tests")}
                          >
                            <td>
                              <button
                                type="button"
                                className="an-stu-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStudentDrawer(t.studentId, "tests");
                                }}
                              >
                                <span>{t.studentName}</span>
                                <span className="an-stu-chevron" aria-hidden="true">
                                  →
                                </span>
                              </button>
                            </td>
                            <td style={{ color: "var(--an-text-sec)" }}>{t.groupName}</td>
                            <td>{t.testTitle}</td>
                            <td>
                              <span className={cn("an-badge", meta.cls)}>{meta.label}</span>
                            </td>
                            <td className="r">
                              <span
                                className={cn(
                                  "an-num-main",
                                  t.status === "NOT_STARTED" && "an-num-zero",
                                )}
                              >
                                {isDash
                                  ? "—"
                                  : max > 0
                                    ? `${t.score} / ${max} (${pct.toFixed(1)}%)`
                                    : `${t.score} б.`}
                              </span>
                            </td>
                            <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                              {formatDateTime(t.startedAt)}
                            </td>
                            <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                              {formatDateTime(t.completedAt)}
                            </td>
                            <td
                              className="r"
                              style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}
                            >
                              {t.status === "IN_PROGRESS" && t.durationSeconds != null
                                ? `${formatDuration(t.durationSeconds)} (идёт)`
                                : formatDuration(t.durationSeconds)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <StudentAnalyticsDrawer
            student={selectedStudent}
            gradebookRow={selectedStudentGradebook}
            studentTests={selectedStudentTests}
            studentChallenges={selectedStudentChallenges}
            studentCtfSummaries={studentCtfSummaries}
            totalCompetitionsCount={
              ctfAnalytics?.totalCompetitionsCount ?? ctfAnalytics?.competitions?.length ?? 0
            }
            studentCtfFilterId={studentCtfFilterId}
            onChangeStudentCtfFilter={setStudentCtfFilterId}
            activeTab={drawerTab}
            onChangeTab={setDrawerTab}
            onClose={closeStudentDrawer}
            onPrev={handlePrevStudent}
            onNext={handleNextStudent}
            canNavigate={navStudentsList.length > 1}
            maxKtScore={maxKtScore}
            maxTotalPoints={maxTotalPoints}
            ctfNorm={ctfNorm}
          />
        </>
      )}
    </div>
  );
};
