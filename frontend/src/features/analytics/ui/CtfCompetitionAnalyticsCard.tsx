import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronUp, FilterX, Search, Users } from "lucide-react";
import { formatCompactAudienceScope } from "@/features/competitions/lib/competitionDisplay";
import type {
  CtfCompetitionAnalyticsResponse,
  CtfCompetitionStudentAnalytics,
  CtfCompetitionSummary,
  CtfCompetitionTaskAnalytics,
} from "@/shared/api/services/analytics";
import { cn } from "@/shared/lib/cn";
import { formatDateTime, formatDuration } from "@/shared/lib/formatDuration";
import { Loader } from "@/shared/ui/Loader/Loader";

interface CtfCompetitionAnalyticsCardProps {
  data: CtfCompetitionAnalyticsResponse | null;
  selectedCompetitionId: string;
  onSelectCompetition: (competitionId: string) => void;
  onSelectStudent: (studentId: string) => void;
  isLoading?: boolean;
  initialStudentSearch?: string;
  hasActiveScopeFilter?: boolean;
  selectedGroupName?: string | null;
  selectedFlowName?: string | null;
  onResetScopeFilter?: () => void;
}

type CtfSubTab = "tasks" | "participants";

const UNCATEGORIZED_LABEL = "Без категории";

const getCtfStudentStatusMeta = (status: CtfCompetitionStudentAnalytics["status"]) => {
  switch (status) {
    case "COMPLETED":
      return { cls: "ok", label: "Решено всё" };
    case "PARTIAL":
      return { cls: "info", label: "Частично" };
    case "IN_PROGRESS":
      return { cls: "warn", label: "В процессе" };
    case "TIME_EXPIRED":
      return { cls: "bad", label: "Не успел" };
    default:
      return { cls: "muted", label: "Не приступал" };
  }
};

const getCompetitionStatusBadgeMeta = (status: string) => {
  switch (status.toUpperCase()) {
    case "ACTIVE":
      return { cls: "ok", label: "Активно" };
    case "DRAFT":
      return { cls: "muted", label: "Черновик" };
    case "COMPLETED":
      return { cls: "info", label: "Завершено" };
    default:
      return { cls: "muted", label: status };
  }
};

const formatDateDdMmYyyy = (date: Date) =>
  date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

const formatTimeHhMm = (date: Date) =>
  date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

const isSameCalendarDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const parseSafeDate = (iso?: string | null): Date | null => {
  if (!iso || iso === "-") return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatCompetitionWindowBadge = (
  startDate?: string | null,
  endDate?: string | null,
): { label: string; title: string } => {
  const start = parseSafeDate(startDate);
  const end = parseSafeDate(endDate);

  const titleStart = start ? start.toLocaleString("ru-RU") : "открыто сразу";
  const titleEnd = end ? end.toLocaleString("ru-RU") : "без ограничения";
  const title = `Старт: ${titleStart} · Финиш: ${titleEnd}`;

  if (start && end) {
    if (isSameCalendarDay(start, end)) {
      return {
        label: `${formatDateDdMmYyyy(start)} · ${formatTimeHhMm(start)}–${formatTimeHhMm(end)}`,
        title,
      };
    }
    return {
      label: `${formatDateDdMmYyyy(start)} ${formatTimeHhMm(start)} – ${formatDateDdMmYyyy(end)} ${formatTimeHhMm(end)}`,
      title,
    };
  }

  if (start) {
    return {
      label: `С ${formatDateDdMmYyyy(start)} · ${formatTimeHhMm(start)}`,
      title,
    };
  }

  if (end) {
    return {
      label: `До ${formatDateDdMmYyyy(end)} · ${formatTimeHhMm(end)}`,
      title,
    };
  }

  return { label: "Без ограничений", title };
};

const formatAudienceLabel = (comp: CtfCompetitionSummary): string =>
  formatCompactAudienceScope({
    visibilityScope:
      comp.visibilityScope === "TARGETED"
        ? "TARGETED"
        : "ALL",
    targetFlowIds: comp.targetFlowIds,
    targetFlowNames: comp.targetFlowNames,
    targetGroupIds: comp.targetGroupIds,
    targetGroupNames: comp.targetGroupNames,
  });

const clampPct = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

const hasFirstBlood = (name?: string | null) => {
  const clean = (name ?? "").trim();
  return Boolean(clean && clean !== "-" && clean !== "—");
};

const isTaskSolved = (task: CtfCompetitionTaskAnalytics) =>
  task.solvedCount > 0 || hasFirstBlood(task.firstBloodStudentName);

const getTaskCategory = (task: CtfCompetitionTaskAnalytics) =>
  task.category?.trim() || UNCATEGORIZED_LABEL;

export const CtfCompetitionAnalyticsCard = ({
  data,
  selectedCompetitionId,
  onSelectCompetition,
  onSelectStudent,
  isLoading = false,
  initialStudentSearch = "",
  hasActiveScopeFilter = false,
  selectedGroupName = null,
  selectedFlowName = null,
  onResetScopeFilter,
}: CtfCompetitionAnalyticsCardProps) => {
  const [subTab, setSubTab] = useState<CtfSubTab>("tasks");

  // Tasks subtab state
  const [taskSearch, setTaskSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [onlySolvedTasks, setOnlySolvedTasks] = useState(false);
  const autoToggleKeyRef = useRef<string>("");

  // Participants subtab state
  const [studentSearch, setStudentSearch] = useState(initialStudentSearch);
  const [hideInactive, setHideInactive] = useState(true);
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

  const solvedTasksCount = useMemo(
    () => tasks.filter(isTaskSolved).length,
    [tasks],
  );
  const hasAnySolvedTask = solvedTasksCount > 0;

  // Reset task filters when competition changes
  useEffect(() => {
    setTaskSearch("");
    setSelectedCategory("");
  }, [selectedCompetition?.id]);

  // Auto-enable "Только с решениями / First Blood" when competition has >= 1 solved task
  useEffect(() => {
    if (!selectedCompetition) return;
    const autoInitKey = `${selectedCompetition.id}:${hasAnySolvedTask ? "1" : "0"}`;
    if (autoToggleKeyRef.current !== autoInitKey) {
      autoToggleKeyRef.current = autoInitKey;
      setOnlySolvedTasks(hasAnySolvedTask);
    }
  }, [selectedCompetition, hasAnySolvedTask]);

  useEffect(() => {
    setExpandedStudentId((prev) =>
      students.some((s) => s.studentId === prev) ? prev : "",
    );
  }, [selectedCompetitionId, students]);

  // Task category summaries across ALL tasks of the selected competition
  const categoryChips = useMemo(() => {
    const map = new Map<string, { total: number; solved: number }>();
    for (const task of tasks) {
      const cat = getTaskCategory(task);
      const entry = map.get(cat) ?? { total: 0, solved: 0 };
      entry.total += 1;
      if (isTaskSolved(task)) {
        entry.solved += 1;
      }
      map.set(cat, entry);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (a === UNCATEGORIZED_LABEL) return 1;
        if (b === UNCATEGORIZED_LABEL) return -1;
        return a.localeCompare(b, "ru", { sensitivity: "base" });
      })
      .map(([key, counts]) => ({ key, label: key, ...counts }));
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    const filtered = tasks.filter((task) => {
      if (selectedCategory && getTaskCategory(task) !== selectedCategory) {
        return false;
      }
      if (onlySolvedTasks && !isTaskSolved(task)) {
        return false;
      }
      if (q) {
        const fbName = hasFirstBlood(task.firstBloodStudentName)
          ? task.firstBloodStudentName
          : "";
        const haystack = [task.taskCode, task.challengeName, fbName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
      if (b.incorrectAttempts !== a.incorrectAttempts) {
        return b.incorrectAttempts - a.incorrectAttempts;
      }
      const keyA = a.taskCode?.trim() || a.challengeName;
      const keyB = b.taskCode?.trim() || b.challengeName;
      return keyA.localeCompare(keyB, "ru", { numeric: true });
    });
  }, [tasks, selectedCategory, onlySolvedTasks, taskSearch]);

  // Participants filtering
  const activeParticipantsCount = useMemo(
    () => students.filter((s) => s.status !== "NOT_STARTED").length,
    [students],
  );

  const searchFilteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.groupName.toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  const inactiveCount = useMemo(
    () => searchFilteredStudents.filter((s) => s.status === "NOT_STARTED").length,
    [searchFilteredStudents],
  );

  const visibleStudents = useMemo(() => {
    if (!hideInactive) return searchFilteredStudents;
    return searchFilteredStudents.filter((s) => s.status !== "NOT_STARTED");
  }, [searchFilteredStudents, hideInactive]);

  const expandedStudent = useMemo(
    () => students.find((s) => s.studentId === expandedStudentId) ?? null,
    [students, expandedStudentId],
  );

  if (isLoading) {
    return (
      <section className="space-y-4" aria-label="Аналитика по CTF-соревнованиям">
        <Loader label="Загрузка аналитики CTF..." />
      </section>
    );
  }

  if (competitions.length === 0 || !selectedCompetition) {
    return (
      <section className="space-y-4" aria-label="Аналитика по CTF-соревнованиям">
        <div className="an-panel">
          {hasActiveScopeFilter ? (
            <div className="an-empty-state an-ctf-empty-state">
              <FilterX
                className="h-8 w-8 opacity-60"
                style={{ color: "var(--an-text-muted)" }}
                aria-hidden="true"
              />
              <div
                className="text-sm font-semibold"
                style={{ color: "var(--an-text)" }}
              >
                {selectedGroupName
                  ? "К выбранной группе не привязано CTF-соревнований"
                  : "К выбранному потоку не привязано CTF-соревнований"}
              </div>
              {(selectedGroupName || selectedFlowName) && (
                <p
                  className="text-xs"
                  style={{ color: "var(--an-text-muted)" }}
                >
                  Фильтр: {selectedGroupName ? `группа «${selectedGroupName}»` : `поток «${selectedFlowName}»`}.
                </p>
              )}
              {onResetScopeFilter && (
                <button
                  type="button"
                  className="an-btn-primary"
                  onClick={onResetScopeFilter}
                >
                  Сбросить фильтр / показать все
                </button>
              )}
            </div>
          ) : (
            <div className="an-empty-state">CTF-соревнования ещё не созданы.</div>
          )}
        </div>
      </section>
    );
  }

  const statusMeta = getCompetitionStatusBadgeMeta(selectedCompetition.status);
  const windowMeta = formatCompetitionWindowBadge(
    selectedCompetition.startDate,
    selectedCompetition.endDate,
  );
  const audienceLabel = formatAudienceLabel(selectedCompetition);

  const totalStudents = students.length;
  const solvedStudentsCount = selectedCompetition.solvedStudentsCount;
  const solvedStudentsPct =
    totalStudents > 0 ? (solvedStudentsCount / totalStudents) * 100 : 0;
  const avgScorePct =
    selectedCompetition.maxScore > 0
      ? (selectedCompetition.avgScore / selectedCompetition.maxScore) * 100
      : 0;
  const totalTasksCount = tasks.length || selectedCompetition.totalTasksCount;
  const firstBloodCount = tasks.filter((t) =>
    hasFirstBlood(t.firstBloodStudentName),
  ).length;
  const firstBloodPct =
    totalTasksCount > 0 ? (firstBloodCount / totalTasksCount) * 100 : 0;
  const totalIncorrectAttempts = tasks.reduce(
    (sum, t) => sum + (t.incorrectAttempts || 0),
    0,
  );
  const tasksWithIncorrectCount = tasks.filter((t) => t.incorrectAttempts > 0).length;

  return (
    <section className="space-y-4" aria-label="Аналитика по CTF-соревнованиям">
      {/* Top context card: competition selector + audience, status, and window badges */}
      <div className="an-ctf-context-card">
        <div className="an-ctf-context-select-group">
          <label htmlFor="an-ctf-comp-select" className="an-ctf-context-label">
            Соревнование
          </label>
          <select
            id="an-ctf-comp-select"
            aria-label="Выбор CTF-соревнования"
            className="an-select-box an-ctf-comp-select"
            value={selectedCompetitionId || data?.selectedCompetitionId || ""}
            onChange={(e) => onSelectCompetition(e.target.value)}
          >
            {competitions.map((comp) => {
              const optionTotal =
                comp.totalStudentsCount ??
                (comp.id === selectedCompetition.id
                  ? students.length
                  : comp.participatedStudentsCount);
              return (
                <option key={comp.id} value={comp.id}>
                  {comp.title} ({comp.solvedStudentsCount}/{optionTotal})
                </option>
              );
            })}
          </select>
        </div>

        <div className="an-ctf-context-badges">
          <span
            className="an-badge info"
            title={`Доступ: ${audienceLabel}`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Доступ: {audienceLabel}</span>
          </span>
          <span className={cn("an-badge", statusMeta.cls)}>
            {statusMeta.label}
          </span>
          <span className="an-badge muted" title={windowMeta.title}>
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{windowMeta.label}</span>
          </span>
        </div>
      </div>

      {/* 4 KPI cards strictly scoped to the selected competition and group/flow */}
      <div className="an-ctf-meta-grid">
        <div className="an-ctf-meta-card">
          <div className="an-ctf-meta-top">
            <span className="an-kpi-label">Решили хотя бы 1 задачу</span>
            <span className="an-kpi-tag green">{solvedStudentsPct.toFixed(1)}%</span>
          </div>
          <div className="an-ctf-meta-value">
            {solvedStudentsCount} <small>/ {totalStudents}</small>
          </div>
          <div className="an-kpi-bar" aria-hidden="true">
            <div
              className="an-kpi-bar-fill"
              style={{
                width: `${clampPct(solvedStudentsPct)}%`,
                background: "var(--an-green)",
              }}
            />
          </div>
        </div>

        <div className="an-ctf-meta-card">
          <div className="an-ctf-meta-top">
            <span className="an-kpi-label">Средний балл (из макс.)</span>
            <span className="an-kpi-tag">{avgScorePct.toFixed(1)}%</span>
          </div>
          <div className="an-ctf-meta-value">
            {selectedCompetition.avgScore.toFixed(1)}{" "}
            <small>/ {selectedCompetition.maxScore}</small>
          </div>
          <div className="an-kpi-bar" aria-hidden="true">
            <div
              className="an-kpi-bar-fill"
              style={{
                width: `${clampPct(avgScorePct)}%`,
                background: "var(--an-accent)",
              }}
            />
          </div>
        </div>

        <div className="an-ctf-meta-card">
          <div className="an-ctf-meta-top">
            <span className="an-kpi-label">Взято First Blood / Задач</span>
            <span className="an-kpi-tag amber">{firstBloodPct.toFixed(1)}%</span>
          </div>
          <div className="an-ctf-meta-value">
            {firstBloodCount} <small>/ {totalTasksCount}</small>
          </div>
          <div className="an-kpi-bar" aria-hidden="true">
            <div
              className="an-kpi-bar-fill"
              style={{
                width: `${clampPct(firstBloodPct)}%`,
                background: "var(--an-amber)",
              }}
            />
          </div>
        </div>

        <div className="an-ctf-meta-card">
          <div className="an-ctf-meta-top">
            <span className="an-kpi-label">Неверных попыток</span>
            <span
              className={cn(
                "an-kpi-tag",
                totalIncorrectAttempts > 0 && "red",
              )}
            >
              {tasksWithIncorrectCount > 0
                ? `По ${tasksWithIncorrectCount} зад.`
                : "Без ошибок"}
            </span>
          </div>
          <div
            className={cn(
              "an-ctf-meta-value",
              totalIncorrectAttempts === 0 && "an-num-zero",
            )}
          >
            {totalIncorrectAttempts}
          </div>
          <div className="an-kpi-foot">
            <span>По выбранному CTF</span>
          </div>
        </div>
      </div>

      {/* Main panel split into 2 subtabs */}
      <div className="an-panel">
        <div
          className="an-ctf-subtabs"
          role="tablist"
          aria-label="Разделы CTF-соревнования"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "tasks"}
            className={cn("an-tab-item", subTab === "tasks" && "active")}
            onClick={() => setSubTab("tasks")}
          >
            <span>Задачи и First Blood</span>
            <span className="an-tab-cnt">{totalTasksCount}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === "participants"}
            className={cn("an-tab-item", subTab === "participants" && "active")}
            onClick={() => setSubTab("participants")}
          >
            <span>Участники</span>
            <span className="an-tab-cnt">
              {activeParticipantsCount} / {totalStudents}
            </span>
          </button>
        </div>

        {subTab === "tasks" && (
          <>
            {categoryChips.length > 0 && (
              <div
                className="an-ctf-cat-chips"
                role="group"
                aria-label="Фильтр задач по категориям"
              >
                <button
                  type="button"
                  className={cn("an-chip-btn", selectedCategory === "" && "active")}
                  aria-pressed={selectedCategory === ""}
                  onClick={() => setSelectedCategory("")}
                >
                  Все{" "}
                  <span className="an-chip-cnt">
                    {solvedTasksCount}/{tasks.length}
                  </span>
                </button>
                {categoryChips.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    className={cn(
                      "an-chip-btn",
                      selectedCategory === cat.key && "active",
                    )}
                    aria-pressed={selectedCategory === cat.key}
                    onClick={() => setSelectedCategory(cat.key)}
                  >
                    {cat.label}{" "}
                    <span className="an-chip-cnt">
                      {cat.solved}/{cat.total}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="an-panel-toolbar">
              <div className="an-pt-left">
                <div className="an-search-wrap">
                  <Search className="an-search-icon" aria-hidden="true" />
                  <input
                    aria-label="Поиск по задачам CTF"
                    className="an-search-input"
                    placeholder="Код задачи, название или First Blood..."
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="an-pt-right">
                <label className="an-switch-label">
                  <input
                    type="checkbox"
                    checked={onlySolvedTasks}
                    onChange={(e) => setOnlySolvedTasks(e.target.checked)}
                  />
                  <span>
                    Только с решениями / First Blood ({solvedTasksCount})
                  </span>
                </label>
              </div>
            </div>

            {visibleTasks.length === 0 ? (
              <div className="an-empty-state">
                {onlySolvedTasks && tasks.length > 0 ? (
                  <>
                    <span>Нет задач с решениями по текущим фильтрам.</span>
                    <button
                      type="button"
                      className="an-btn-ghost"
                      onClick={() => setOnlySolvedTasks(false)}
                    >
                      Показать все задачи
                    </button>
                  </>
                ) : (taskSearch.trim() || selectedCategory) && tasks.length > 0 ? (
                  <>
                    <span>Задачи не найдены по текущим фильтрам.</span>
                    <button
                      type="button"
                      className="an-btn-ghost"
                      onClick={() => {
                        setTaskSearch("");
                        setSelectedCategory("");
                      }}
                    >
                      Сбросить фильтры
                    </button>
                  </>
                ) : (
                  <span>В этом соревновании пока нет задач.</span>
                )}
              </div>
            ) : (
              <div className="an-table-wrap an-ctf-tasks-table-wrap">
                <table className="an-table an-ctf-tasks-table">
                  <thead>
                    <tr>
                      <th>Задача</th>
                      <th>Категория</th>
                      <th className="r">Баллы</th>
                      <th className="r">Решаемость</th>
                      <th>First Blood</th>
                      <th className="r">Неверных попыток</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTasks.map((task) => {
                      const pct = clampPct(task.solvePercentage);
                      const fbActive = hasFirstBlood(task.firstBloodStudentName);
                      const isZeroSolved = task.solvedCount === 0;
                      const barColor =
                        pct >= 50
                          ? "var(--an-green)"
                          : pct > 0
                            ? "var(--an-accent)"
                            : "var(--an-border-strong)";

                      return (
                        <tr key={task.challengeId}>
                          <td>
                            <div className="an-task-title-cell">
                              {task.taskCode?.trim() && (
                                <span className="an-task-code-badge">
                                  {task.taskCode.trim()}
                                </span>
                              )}
                              <span className="an-task-title-text">
                                {task.challengeName}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className="an-cat-chip">
                              {getTaskCategory(task)}
                            </span>
                          </td>
                          <td className="r">
                            <span
                              className={cn(
                                "an-num-main",
                                task.maxScore === 0 && "an-num-zero",
                              )}
                            >
                              {task.maxScore}
                            </span>
                          </td>
                          <td className="r">
                            <div className="an-perf-cell">
                              <span
                                className={cn(
                                  "an-num-main",
                                  isZeroSolved && "an-num-zero",
                                )}
                              >
                                {task.solvePercentage.toFixed(1)}%
                              </span>
                              <div className="an-mini-bar" aria-hidden="true">
                                <div
                                  className="an-mini-bar-fill"
                                  style={{
                                    width: `${pct}%`,
                                    background: barColor,
                                  }}
                                />
                              </div>
                              <span
                                className={cn(
                                  "an-num-sub",
                                  isZeroSolved && "an-num-zero",
                                )}
                              >
                                {task.solvedCount} / {task.totalStudentsCount}
                              </span>
                            </div>
                          </td>
                          <td>
                            {fbActive ? (
                              <div className="an-fb-pill">
                                <span>🩸 {task.firstBloodStudentName}</span>
                                {task.firstBloodTime &&
                                  task.firstBloodTime !== "-" && (
                                    <span className="an-fb-time">
                                      · {formatDateTime(task.firstBloodTime)}
                                    </span>
                                  )}
                              </div>
                            ) : (
                              <span className="an-num-zero">—</span>
                            )}
                          </td>
                          <td className="r">
                            <span
                              className={cn(
                                "an-num-main",
                                task.incorrectAttempts === 0 && "an-num-zero",
                              )}
                            >
                              {task.incorrectAttempts}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {subTab === "participants" && (
          <>
            <div className="an-panel-toolbar">
              <div className="an-pt-left">
                <div className="an-search-wrap">
                  <Search className="an-search-icon" aria-hidden="true" />
                  <input
                    aria-label="Поиск студента в CTF"
                    className="an-search-input"
                    placeholder="Поиск участника..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="an-pt-right">
                <label className="an-switch-label">
                  <input
                    type="checkbox"
                    checked={hideInactive}
                    onChange={(e) => setHideInactive(e.target.checked)}
                  />
                  <span>Скрыть не приступавших ({inactiveCount})</span>
                </label>
              </div>
            </div>

            {visibleStudents.length === 0 ? (
              <div className="an-empty-state">
                {hideInactive && inactiveCount > 0 ? (
                  <>
                    <span>Нет участников с активностью по текущим фильтрам.</span>
                    <button
                      type="button"
                      className="an-btn-ghost"
                      onClick={() => setHideInactive(false)}
                    >
                      Показать всех ({inactiveCount})
                    </button>
                  </>
                ) : (
                  <span>Участники не найдены.</span>
                )}
              </div>
            ) : (
              <div className="an-table-wrap">
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Студент</th>
                      <th>Группа</th>
                      <th>Статус</th>
                      <th className="c">Задачи</th>
                      <th className="r">Баллы (%)</th>
                      <th className="c">Попытки</th>
                      <th>Начало</th>
                      <th>Последнее решение</th>
                      <th className="r">Потрачено времени</th>
                      <th className="c">Детали</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleStudents.map((s) => {
                      const meta = getCtfStudentStatusMeta(s.status);
                      const isExpanded = expandedStudentId === s.studentId;
                      const isInactive = s.status === "NOT_STARTED";
                      return (
                        <tr
                          key={s.studentId}
                          className="an-row-clickable"
                          onClick={() => onSelectStudent(s.studentId)}
                        >
                          <td>
                            <button
                              type="button"
                              className="an-stu-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectStudent(s.studentId);
                              }}
                            >
                              <span>{s.studentName}</span>
                              <span className="an-stu-chevron" aria-hidden="true">
                                →
                              </span>
                            </button>
                          </td>
                          <td style={{ color: "var(--an-text-sec)" }}>{s.groupName}</td>
                          <td>
                            <span className={cn("an-badge", meta.cls)}>{meta.label}</span>
                          </td>
                          <td className="c">
                            <span
                              className={cn(
                                "an-num-main",
                                isInactive && "an-num-zero",
                              )}
                            >
                              {s.solvedTasksCount} / {s.totalTasksCount}
                            </span>
                          </td>
                          <td className="r">
                            <span
                              className={cn(
                                "an-num-main",
                                isInactive && "an-num-zero",
                              )}
                            >
                              {s.maxScore > 0
                                ? `${s.scoreAwarded} / ${s.maxScore} (${s.percentage.toFixed(1)}%)`
                                : `${s.scoreAwarded} б.`}
                            </span>
                          </td>
                          <td
                            className={cn("c", isInactive && "an-num-zero")}
                            style={{ color: "var(--an-text-sec)" }}
                          >
                            {s.attemptsCount}
                            {s.incorrectAttempts > 0
                              ? ` (неверн.: ${s.incorrectAttempts})`
                              : ""}
                          </td>
                          <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                            {formatDateTime(s.startedAt)}
                          </td>
                          <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                            {formatDateTime(s.lastSolvedAt)}
                          </td>
                          <td
                            className="r"
                            style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}
                          >
                            {formatDuration(s.durationSeconds)}
                          </td>
                          <td
                            className="c"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={cn(
                                "an-btn-ghost",
                                isExpanded && "border-primary",
                              )}
                              style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                              onClick={() =>
                                setExpandedStudentId((prev) =>
                                  prev === s.studentId ? "" : s.studentId,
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
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {expandedStudent && (
              <div className="an-expanded-panel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4
                      className="text-sm font-semibold"
                      style={{ color: "var(--an-text)" }}
                    >
                      Задачи студента «{expandedStudent.studentName}» в CTF «
                      {selectedCompetition.title}»
                    </h4>
                    <p
                      className="mt-0.5 text-xs tabular-nums"
                      style={{ color: "var(--an-text-sec)" }}
                    >
                      Решено {expandedStudent.solvedTasksCount} из{" "}
                      {expandedStudent.totalTasksCount} · Набрано{" "}
                      {expandedStudent.scoreAwarded} / {expandedStudent.maxScore} б. · Потрачено:{" "}
                      {formatDuration(expandedStudent.durationSeconds)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="an-btn-ghost"
                    style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                    onClick={() => setExpandedStudentId("")}
                  >
                    Закрыть
                  </button>
                </div>

                {expandedStudent.tasks.length === 0 ? (
                  <div
                    className="text-xs"
                    style={{ color: "var(--an-text-muted)" }}
                  >
                    Нет данных по отдельным задачам.
                  </div>
                ) : (
                  <div className="an-table-wrap" style={{ maxHeight: 320 }}>
                    <table className="an-table" style={{ minWidth: 720 }}>
                      <thead>
                        <tr>
                          <th>Задание</th>
                          <th>Категория</th>
                          <th>Статус</th>
                          <th className="r">Баллы</th>
                          <th className="c">Попыток</th>
                          <th>Начало</th>
                          <th>Решение</th>
                          <th className="r">Потрачено времени</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expandedStudent.tasks.map((t) => (
                          <tr key={t.challengeId}>
                            <td className="font-medium">{t.challengeName}</td>
                            <td style={{ color: "var(--an-text-sec)" }}>
                              {t.category || "—"}
                            </td>
                            <td>
                              <span
                                className={cn(
                                  "an-badge",
                                  t.solved
                                    ? "ok"
                                    : t.attemptsCount > 0
                                      ? "info"
                                      : "muted",
                                )}
                              >
                                {t.solved
                                  ? "Решено"
                                  : t.attemptsCount > 0
                                    ? "Есть попытки"
                                    : "Не приступал"}
                              </span>
                            </td>
                            <td className="r">
                              <span className={cn("an-num-main", !t.solved && "an-num-zero")}>
                                {t.solved
                                  ? `${t.scoreAwarded} / ${t.maxScore}`
                                  : `— / ${t.maxScore}`}
                              </span>
                            </td>
                            <td className="c">{t.attemptsCount}</td>
                            <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                              {formatDateTime(t.startedAt)}
                            </td>
                            <td style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}>
                              {formatDateTime(t.solvedAt)}
                            </td>
                            <td
                              className="r"
                              style={{ color: "var(--an-text-sec)", whiteSpace: "nowrap" }}
                            >
                              {formatDuration(t.durationSeconds)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
