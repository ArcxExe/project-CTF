import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import type {
  CtfCompetitionAnalyticsResponse,
  CtfCompetitionStudentAnalytics,
  CtfCompetitionTaskAnalytics,
  TaskAnalytics,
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
  globalTasks?: TaskAnalytics[];
}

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

const clampPct = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

const hasFirstBlood = (name?: string | null) => {
  const clean = (name ?? "").trim();
  return Boolean(clean && clean !== "-" && clean !== "—");
};

type TaskCardItem = {
  challengeId: string;
  challengeName: string;
  category?: string;
  maxScore?: number;
  solvePercentage: number;
  solvedCount?: number;
  totalStudentsCount?: number;
  firstBloodStudentName: string;
  firstBloodTime: string;
  incorrectAttempts: number;
  avgSolveDurationSeconds?: number | null;
};

const normalizeTaskCards = (
  compTasks: CtfCompetitionTaskAnalytics[],
  globalTasks: TaskAnalytics[],
): TaskCardItem[] => {
  if (compTasks.length > 0) {
    return compTasks.map((t) => ({
      challengeId: t.challengeId,
      challengeName: t.challengeName,
      category: t.category,
      maxScore: t.maxScore,
      solvePercentage: t.solvePercentage,
      solvedCount: t.solvedCount,
      totalStudentsCount: t.totalStudentsCount,
      firstBloodStudentName: t.firstBloodStudentName,
      firstBloodTime: t.firstBloodTime,
      incorrectAttempts: t.incorrectAttempts,
      avgSolveDurationSeconds: t.avgSolveDurationSeconds,
    }));
  }
  return globalTasks.map((t) => ({
    challengeId: t.challengeId,
    challengeName: t.challengeName,
    solvePercentage: t.solvePercentage,
    firstBloodStudentName: t.firstBloodStudentName,
    firstBloodTime: t.firstBloodTime,
    incorrectAttempts: t.incorrectAttempts,
  }));
};

export const CtfCompetitionAnalyticsCard = ({
  data,
  selectedCompetitionId,
  onSelectCompetition,
  onSelectStudent,
  isLoading = false,
  initialStudentSearch = "",
  globalTasks = [],
}: CtfCompetitionAnalyticsCardProps) => {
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
  const taskCards = useMemo(
    () => normalizeTaskCards(data?.tasks ?? [], globalTasks),
    [data?.tasks, globalTasks],
  );

  useEffect(() => {
    setExpandedStudentId((prev) =>
      students.some((s) => s.studentId === prev) ? prev : "",
    );
  }, [selectedCompetitionId, students]);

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

  return (
    <section className="space-y-4" aria-label="Аналитика по CTF-соревнованиям">
      {isLoading ? (
        <Loader label="Загрузка аналитики CTF..." />
      ) : (
        <>
          {selectedCompetition && (
            <div className="an-ctf-meta-grid">
              <div className="an-ctf-meta-card">
                <span>Решили хотя бы 1 задачу</span>
                <strong>
                  {selectedCompetition.solvedStudentsCount} / {students.length}
                </strong>
              </div>
              <div className="an-ctf-meta-card">
                <span>Средний балл (из макс.)</span>
                <strong>
                  {selectedCompetition.avgScore.toFixed(1)} / {selectedCompetition.maxScore}
                </strong>
              </div>
              <div className="an-ctf-meta-card">
                <span>Задач в CTF</span>
                <strong>{selectedCompetition.totalTasksCount}</strong>
              </div>
              <div className="an-ctf-meta-card">
                <span>Окно проведения</span>
                <strong className="an-ctf-meta-window">
                  {selectedCompetition.startDate
                    ? `С ${formatDateTime(selectedCompetition.startDate)}`
                    : "Старт: открыто сразу"}
                  {selectedCompetition.endDate
                    ? ` · До ${formatDateTime(selectedCompetition.endDate)}`
                    : ""}
                </strong>
              </div>
            </div>
          )}

          {taskCards.length > 0 && (
            <div className="space-y-2.5">
              <div className="an-drawer-sec-title" style={{ marginBottom: 0 }}>
                Игровая аналитика (По задачам CTF)
              </div>
              <div className="an-ctf-tasks-grid">
                {taskCards.map((task) => {
                  const pct = clampPct(task.solvePercentage);
                  const fbActive = hasFirstBlood(task.firstBloodStudentName);
                  return (
                    <article key={task.challengeId} className="an-ctf-task-card">
                      <div className="an-kpi-top" style={{ alignItems: "flex-start" }}>
                        <div className="min-w-0">
                          <div className="an-ctf-task-title">{task.challengeName}</div>
                          {task.category && (
                            <div className="an-ctf-task-cat">{task.category}</div>
                          )}
                        </div>
                        <span
                          className={cn(
                            "an-badge",
                            pct >= 50 ? "ok" : pct > 0 ? "info" : "muted",
                          )}
                        >
                          {task.solvePercentage.toFixed(1)}% решили
                        </span>
                      </div>
                      <div className="an-kpi-bar" aria-hidden="true">
                        <div
                          className="an-kpi-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: pct > 0 ? "var(--an-green)" : "var(--an-amber)",
                          }}
                        />
                      </div>
                      {fbActive ? (
                        <div className="an-fb-pill">
                          <span>🩸 First Blood: {task.firstBloodStudentName}</span>
                          {task.firstBloodTime && task.firstBloodTime !== "-" && (
                            <span>· {formatDateTime(task.firstBloodTime)}</span>
                          )}
                        </div>
                      ) : (
                        <div className="an-fb-empty">First Blood ещё не взят</div>
                      )}
                      <div className="an-kpi-foot">
                        <span>Неверных попыток: {task.incorrectAttempts}</span>
                        <span>
                          {task.maxScore != null ? `Макс: ${task.maxScore} б.` : ""}
                          {task.maxScore != null && task.avgSolveDurationSeconds != null
                            ? " · "
                            : ""}
                          {task.avgSolveDurationSeconds != null
                            ? `Ср.: ${formatDuration(task.avgSolveDurationSeconds)}`
                            : ""}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {competitions.length === 0 || !selectedCompetition ? (
            <div className="an-panel">
              <div className="an-empty-state">CTF-соревнования ещё не созданы.</div>
            </div>
          ) : (
            <div className="an-panel">
              <div className="an-panel-toolbar">
                <div className="an-pt-left">
                  <select
                    aria-label="Выбор CTF-соревнования"
                    className="an-select-box an-select-box--sm"
                    value={selectedCompetitionId || data?.selectedCompetitionId || ""}
                    onChange={(e) => onSelectCompetition(e.target.value)}
                  >
                    {competitions.map((comp) => (
                      <option key={comp.id} value={comp.id}>
                        {comp.title} (
                        {comp.solvedStudentsCount}/
                        {students.length || comp.participatedStudentsCount})
                      </option>
                    ))}
                  </select>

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
            </div>
          )}
        </>
      )}
    </section>
  );
};
