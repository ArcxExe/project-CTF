import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import type {
  StudentAnalytics,
  StudentChallengeAnalytics,
  StudentTestAnalytics,
} from "@/shared/api/services/analytics";
import type { GradebookRowDto } from "@/shared/api/services/gradebook";
import { studentsApi, type AdminStudentAttempt } from "@/shared/api/services/students";
import { cn } from "@/shared/lib/cn";
import { formatDateTime, formatDuration } from "@/shared/lib/formatDuration";

export interface StudentCtfSummaryItem {
  id: string;
  title: string;
  solvedCount: number;
  totalCount: number;
  scoreAwarded: number;
  maxScore: number;
  startedAt: string | null;
  durationSeconds: number | null;
}

export type DrawerSubTab = "gradebook" | "tests" | "challenges" | "attempts";

type ChallengeStatusFilter = "all" | "solved" | "wrong" | "attempted" | "not_started";
type ChallengeStatusKey = "solved" | "wrong" | "opened" | "not_started";
type ChallengeSortOption =
  | "activity"
  | "wrong_first"
  | "solved_first"
  | "category"
  | "attempts_desc"
  | "score_desc"
  | "title";
type AttemptResultFilter = "all" | "correct" | "incorrect";

interface StudentAnalyticsDrawerProps {
  student: StudentAnalytics | null;
  gradebookRow: GradebookRowDto | null;
  studentTests: StudentTestAnalytics[];
  studentChallenges: StudentChallengeAnalytics[];
  studentCtfSummaries: StudentCtfSummaryItem[];
  totalCompetitionsCount?: number;
  studentCtfFilterId: string;
  onChangeStudentCtfFilter: (competitionId: string) => void;
  activeTab: DrawerSubTab;
  onChangeTab: (tab: DrawerSubTab) => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  canNavigate: boolean;
  maxKtScore: number;
  maxTotalPoints: number;
  ctfNorm: number;
}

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

const getChallengeStatusKey = (c: StudentChallengeAnalytics): ChallengeStatusKey => {
  if (c.solved) return "solved";
  if (c.attemptsCount > 0) return "wrong";
  if (c.startedAt && c.startedAt !== "-") return "opened";
  return "not_started";
};

const getChallengeStatusMeta = (status: ChallengeStatusKey) => {
  switch (status) {
    case "solved":
      return { cls: "ok", label: "Решено" };
    case "wrong":
      return { cls: "bad", label: "Есть ошибки" };
    case "opened":
      return { cls: "info", label: "Открывал" };
    default:
      return { cls: "muted", label: "Не приступал" };
  }
};

const formatAttemptTimestamp = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso || "—";
  }
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

export const StudentAnalyticsDrawer = ({
  student,
  gradebookRow,
  studentTests,
  studentChallenges,
  studentCtfSummaries,
  totalCompetitionsCount,
  studentCtfFilterId,
  onChangeStudentCtfFilter,
  activeTab,
  onChangeTab,
  onClose,
  onPrev,
  onNext,
  canNavigate,
  maxKtScore,
  maxTotalPoints,
  ctfNorm,
}: StudentAnalyticsDrawerProps) => {
  const studentId = student?.id ?? null;

  // Attempts loading state
  const [attempts, setAttempts] = useState<AdminStudentAttempt[]>([]);
  const [hasLoadedAttempts, setHasLoadedAttempts] = useState(false);
  const [isAttemptsLoading, setIsAttemptsLoading] = useState(false);
  const [attemptsError, setAttemptsError] = useState<string | null>(null);

  // Challenges tab filters & sorting
  const [challengeSearch, setChallengeSearch] = useState("");
  const [challengeStatusFilter, setChallengeStatusFilter] = useState<ChallengeStatusFilter>("all");
  const [challengeCategoryFilter, setChallengeCategoryFilter] = useState("");
  const [challengeSort, setChallengeSort] = useState<ChallengeSortOption>("activity");

  // Attempts tab filters
  const [attemptSearch, setAttemptSearch] = useState("");
  const [attemptResultFilter, setAttemptResultFilter] = useState<AttemptResultFilter>("all");
  const [attemptCompetitionFilter, setAttemptCompetitionFilter] = useState("");
  const [attemptCategoryFilter, setAttemptCategoryFilter] = useState("");
  const [onlySignals, setOnlySignals] = useState(false);
  const [attemptTaskFilter, setAttemptTaskFilter] = useState<{ id: string; title: string } | null>(
    null,
  );

  const loadAttempts = useCallback(async (targetId: string, signal?: { cancelled: boolean }) => {
    setIsAttemptsLoading(true);
    setAttemptsError(null);
    try {
      const data = await studentsApi.getStudentAttempts(targetId, { limit: 500 });
      if (!signal?.cancelled) {
        setAttempts(Array.isArray(data) ? data : []);
        setHasLoadedAttempts(true);
      }
    } catch (err: unknown) {
      if (!signal?.cancelled) {
        setAttemptsError(
          err instanceof Error && err.message
            ? err.message
            : "Не удалось загрузить попытки студента",
        );
      }
    } finally {
      if (!signal?.cancelled) {
        setIsAttemptsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!studentId) {
      setAttempts([]);
      setHasLoadedAttempts(false);
      setAttemptsError(null);
      return;
    }

    // Reset per-student internal filters on student switch
    setChallengeSearch("");
    setChallengeStatusFilter("all");
    setChallengeCategoryFilter("");
    setChallengeSort("activity");
    setAttemptSearch("");
    setAttemptResultFilter("all");
    setAttemptCompetitionFilter("");
    setAttemptCategoryFilter("");
    setOnlySignals(false);
    setAttemptTaskFilter(null);
    setAttempts([]);
    setHasLoadedAttempts(false);
    setAttemptsError(null);

    const token = { cancelled: false };
    void loadAttempts(studentId, token);
    return () => {
      token.cancelled = true;
    };
  }, [studentId, loadAttempts]);

  useEffect(() => {
    if (!student) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [student, onClose]);

  const challengeCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of studentChallenges) {
      if (c.challengeId && c.category) {
        map.set(c.challengeId, c.category);
      }
    }
    return map;
  }, [studentChallenges]);

  const signalsByTaskId = useMemo(() => {
    const map = new Map<string, number>();
    for (const attempt of attempts) {
      if (Array.isArray(attempt.signals) && attempt.signals.length > 0 && attempt.taskId) {
        map.set(attempt.taskId, (map.get(attempt.taskId) ?? 0) + 1);
      }
    }
    return map;
  }, [attempts]);

  const flaggedCount = useMemo(
    () => attempts.filter((a) => Array.isArray(a.signals) && a.signals.length > 0).length,
    [attempts],
  );

  const challengeCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of studentChallenges) {
      if (c.category && c.category.trim()) {
        set.add(c.category.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
  }, [studentChallenges]);

  const challengeStatusCounts = useMemo(() => {
    let solved = 0;
    let wrong = 0;
    let attempted = 0;
    let notStarted = 0;
    for (const c of studentChallenges) {
      const key = getChallengeStatusKey(c);
      if (key === "solved") {
        solved += 1;
        attempted += 1;
      } else if (key === "wrong") {
        wrong += 1;
        attempted += 1;
      } else if (key === "opened") {
        attempted += 1;
      } else {
        notStarted += 1;
      }
    }
    return {
      all: studentChallenges.length,
      solved,
      wrong,
      attempted,
      not_started: notStarted,
    };
  }, [studentChallenges]);

  const filteredAndSortedChallenges = useMemo(() => {
    const query = challengeSearch.trim().toLowerCase();
    const filtered = studentChallenges.filter((c) => {
      const key = getChallengeStatusKey(c);
      if (challengeStatusFilter === "solved" && key !== "solved") return false;
      if (challengeStatusFilter === "wrong" && key !== "wrong") return false;
      if (challengeStatusFilter === "attempted" && key === "not_started") return false;
      if (challengeStatusFilter === "not_started" && key !== "not_started") return false;
      if (challengeCategoryFilter && (c.category ?? "").trim() !== challengeCategoryFilter) {
        return false;
      }
      if (query) {
        const hay = [
          c.challengeName,
          c.category ?? "",
          ...(c.competitionTitles ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const rankBySort: Record<string, Record<ChallengeStatusKey, number>> = {
      activity: { wrong: 0, solved: 1, opened: 2, not_started: 3 },
      wrong_first: { wrong: 0, opened: 1, solved: 2, not_started: 3 },
      solved_first: { solved: 0, wrong: 1, opened: 2, not_started: 3 },
    };

    return [...filtered].sort((a, b) => {
      const ka = getChallengeStatusKey(a);
      const kb = getChallengeStatusKey(b);
      if (challengeSort in rankBySort) {
        const diff = rankBySort[challengeSort][ka] - rankBySort[challengeSort][kb];
        if (diff !== 0) return diff;
        if (b.attemptsCount !== a.attemptsCount) return b.attemptsCount - a.attemptsCount;
        return a.challengeName.localeCompare(b.challengeName, "ru");
      }
      if (challengeSort === "category") {
        const catDiff = (a.category ?? "").localeCompare(b.category ?? "", "ru");
        if (catDiff !== 0) return catDiff;
        return a.challengeName.localeCompare(b.challengeName, "ru");
      }
      if (challengeSort === "attempts_desc") {
        if (b.attemptsCount !== a.attemptsCount) return b.attemptsCount - a.attemptsCount;
        return a.challengeName.localeCompare(b.challengeName, "ru");
      }
      if (challengeSort === "score_desc") {
        const sa = a.solved ? a.scoreAwarded : 0;
        const sb = b.solved ? b.scoreAwarded : 0;
        if (sb !== sa) return sb - sa;
        if (b.maxScore !== a.maxScore) return b.maxScore - a.maxScore;
        return a.challengeName.localeCompare(b.challengeName, "ru");
      }
      return a.challengeName.localeCompare(b.challengeName, "ru");
    });
  }, [
    studentChallenges,
    challengeSearch,
    challengeStatusFilter,
    challengeCategoryFilter,
    challengeSort,
  ]);

  const attemptCompetitions = useMemo(() => {
    const map = new Map<string, string>();
    for (const comp of studentCtfSummaries) {
      map.set(comp.id, comp.title);
    }
    for (const attempt of attempts) {
      if (attempt.competitionId && !map.has(attempt.competitionId)) {
        map.set(attempt.competitionId, attempt.competitionTitle || attempt.competitionId);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [studentCtfSummaries, attempts]);

  const attemptCategories = useMemo(() => {
    const set = new Set<string>();
    for (const attempt of attempts) {
      const cat = (attempt.taskCategory || challengeCategoryMap.get(attempt.taskId) || "").trim();
      if (cat) {
        set.add(cat);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
  }, [attempts, challengeCategoryMap]);

  const filteredAttempts = useMemo(() => {
    const query = attemptSearch.trim().toLowerCase();
    return attempts.filter((attempt) => {
      if (attemptTaskFilter && attempt.taskId !== attemptTaskFilter.id) return false;
      if (attemptResultFilter === "correct" && !attempt.isCorrect) return false;
      if (attemptResultFilter === "incorrect" && attempt.isCorrect) return false;
      if (attemptCompetitionFilter && attempt.competitionId !== attemptCompetitionFilter) {
        return false;
      }
      const resolvedCat = (
        attempt.taskCategory ||
        challengeCategoryMap.get(attempt.taskId) ||
        ""
      ).trim();
      if (attemptCategoryFilter && resolvedCat !== attemptCategoryFilter) return false;
      if (onlySignals && (!Array.isArray(attempt.signals) || attempt.signals.length === 0)) {
        return false;
      }
      if (query) {
        const haystack = [
          attempt.taskTitle,
          attempt.competitionTitle ?? "",
          attempt.submittedFlag ?? "",
          resolvedCat,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [
    attempts,
    attemptTaskFilter,
    attemptResultFilter,
    attemptCompetitionFilter,
    attemptCategoryFilter,
    onlySignals,
    attemptSearch,
    challengeCategoryMap,
  ]);

  const handleJumpToTaskAttempts = (challenge: StudentChallengeAnalytics) => {
    setAttemptTaskFilter({ id: challenge.challengeId, title: challenge.challengeName });
    setAttemptSearch("");
    setAttemptResultFilter("all");
    setOnlySignals(false);
    setAttemptCompetitionFilter("");
    setAttemptCategoryFilter("");
    onChangeTab("attempts");
  };

  if (!student) return null;

  const grade =
    student.numericGrade ??
    (student.recommendedGrade !== "Н/Д" ? Number(student.recommendedGrade) : 2);
  const acceptedLabs = student.acceptedLabsCount ?? 0;
  const exactLab = student.exactLabScore ?? student.labScore;
  const admissionBadge = student.isEligible
    ? {
        cls: "ok",
        label: acceptedLabs < 8 ? `Допуск ЛР (вручную, ${acceptedLabs}/8)` : "Допуск ЛР ✓",
      }
    : {
        cls: "bad",
        label:
          acceptedLabs === 0 && exactLab > 0
            ? "Недопуск — зачёт не подтверждён"
            : `Недопуск (${acceptedLabs}/8)`,
      };

  const ktItems = [1, 2, 3, 4].map((n) => {
    const score =
      gradebookRow?.ktScores?.[n] ??
      (n === 1
        ? gradebookRow?.kt1
        : n === 2
          ? gradebookRow?.kt2
          : n === 3
            ? gradebookRow?.kt3
            : gradebookRow?.kt4) ??
      0;
    const maxScore =
      gradebookRow?.maxKtScores?.[n] ??
      (n === 1
        ? gradebookRow?.maxKt1
        : n === 2
          ? gradebookRow?.maxKt2
          : n === 3
            ? gradebookRow?.maxKt3
            : gradebookRow?.maxKt4);
    return { n, score, maxScore };
  });

  const statusPills: Array<{ key: ChallengeStatusFilter; label: string; count: number }> = [
    { key: "all", label: "Все", count: challengeStatusCounts.all },
    { key: "solved", label: "Решено", count: challengeStatusCounts.solved },
    { key: "wrong", label: "С ошибками", count: challengeStatusCounts.wrong },
    { key: "attempted", label: "Приступал", count: challengeStatusCounts.attempted },
    { key: "not_started", label: "Не приступал", count: challengeStatusCounts.not_started },
  ];

  const showGroupScopeBadge =
    studentCtfSummaries.length > 0 && Boolean(student.groupName && student.groupName.trim());
  const hasFilteredOutCompetitions =
    typeof totalCompetitionsCount === "number" &&
    totalCompetitionsCount > studentCtfSummaries.length;

  return (
    <>
      <div
        className="an-drawer-backdrop"
        data-testid="student-drawer-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        id="detailed-student-analytics"
        role="dialog"
        aria-modal="true"
        aria-label="Индивидуальная карточка успеваемости студента"
        className="an-drawer"
      >
        <div className="an-drawer-head">
          <div className="min-w-0">
            <h2 className="an-drawer-name">{student.fio || student.fullName}</h2>
            <div className="an-drawer-sub">
              <span>{student.groupName ? `Группа ${student.groupName}` : "Без группы"}</span>
              <span>·</span>
              <span className={cn("an-badge", admissionBadge.cls)}>{admissionBadge.label}</span>
              <span
                className={cn(
                  "an-badge",
                  grade >= 4 ? (grade === 5 ? "ok" : "info") : grade === 3 ? "warn" : "bad",
                )}
              >
                Оценка: {grade}
              </span>
            </div>
          </div>

          <div className="an-drawer-nav">
            <button
              type="button"
              className="an-icon-sq"
              aria-label="Предыдущий студент"
              title="Предыдущий студент"
              disabled={!canNavigate}
              onClick={onPrev}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="an-icon-sq"
              aria-label="Следующий студент"
              title="Следующий студент"
              disabled={!canNavigate}
              onClick={onNext}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="an-icon-sq"
              aria-label="Закрыть"
              title="Закрыть (Esc)"
              onClick={onClose}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="an-drawer-body">
          <div className="an-drawer-metrics">
            <div className="an-dm-box">
              <small>Общее ЛР</small>
              <strong>{exactLab.toFixed(2)}</strong>
            </div>
            <div className="an-dm-box">
              <small>Общее КТ</small>
              <strong title={`из ${student.maxKtScore ?? maxKtScore}`}>
                {(student.ktScore ?? 0).toFixed(2)}
              </strong>
            </div>
            <div className="an-dm-box">
              <small>Итог</small>
              <strong title={`из ${student.maxTotalPoints ?? maxTotalPoints}`}>
                {(student.totalPoints ?? 0).toFixed(2)}
              </strong>
            </div>
            <div className="an-dm-box">
              <small>CTF</small>
              <strong title={`норма ${student.ctfNorm ?? ctfNorm}`}>
                {student.ctfScore} б.
              </strong>
            </div>
            <div className="an-dm-box">
              <small>Успев. S%</small>
              <strong style={{ color: "var(--an-accent-text)" }}>
                {(student.sScore ?? student.totalScore100).toFixed(2)}%
              </strong>
            </div>
          </div>

          <div className="an-drawer-tabs-scroll">
            <div
              role="tablist"
              aria-label="Детализация по студенту"
              className="an-seg-pills"
              style={{ width: "fit-content" }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "gradebook"}
                className={cn("an-seg-pill", activeTab === "gradebook" && "active")}
                onClick={() => onChangeTab("gradebook")}
              >
                ЛР 1–8 и КТ 1–4
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tests"}
                className={cn("an-seg-pill", activeTab === "tests" && "active")}
                onClick={() => onChangeTab("tests")}
              >
                Тесты ({studentTests.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "challenges"}
                className={cn("an-seg-pill", activeTab === "challenges" && "active")}
                onClick={() => onChangeTab("challenges")}
              >
                Задания CTF ({studentChallenges.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "attempts"}
                className={cn(
                  "an-seg-pill an-seg-pill--inline",
                  activeTab === "attempts" && "active",
                )}
                onClick={() => onChangeTab("attempts")}
              >
                <span>Попытки{hasLoadedAttempts ? ` (${attempts.length})` : ""}</span>
                {flaggedCount > 0 && (
                  <span className="an-tab-signal-badge" title={`Сигналов: ${flaggedCount}`}>
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {flaggedCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {activeTab === "gradebook" &&
            (gradebookRow ? (
              <div className="space-y-4">
                <div>
                  <div className="an-drawer-sec-title">Лабораторные работы (ЛР 1–8)</div>
                  <div className="an-lr-grid">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                      const cell = gradebookRow.labs?.[n];
                      const accepted = Boolean(cell?.accepted);
                      const score = cell?.score ?? 0;
                      const maxScore = cell?.maxScore ?? 0;
                      return (
                        <div key={n} className={cn("an-lr-tile", accepted && "done")}>
                          <div className="an-lr-tile-top">
                            <span>ЛР {n}</span>
                            <span>{maxScore > 0 ? `из ${maxScore}` : ""}</span>
                          </div>
                          <div className="an-lr-tile-val">{score.toFixed(2)}</div>
                          <div className="an-lr-tile-status">
                            {accepted ? "Зачтено ✓" : score > 0 ? "Не зачтено" : "Не сдано"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="an-drawer-sec-title">Контрольные точки (КТ 1–4)</div>
                  <div className="an-lr-grid">
                    {ktItems.map((kt) => (
                      <div key={kt.n} className={cn("an-lr-tile", kt.score > 0 && "done")}>
                        <div className="an-lr-tile-top">
                          <span>КТ {kt.n}</span>
                          <span>{kt.maxScore ? `макс. ${kt.maxScore}` : ""}</span>
                        </div>
                        <div className="an-lr-tile-val">{kt.score.toFixed(2)}</div>
                        <div className="an-lr-tile-status">
                          {kt.score > 0 ? "Сдано" : "Нет балла"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="an-drawer-summary-row">
                  <div className="an-drawer-summary-item">
                    <span>Токен</span>
                    <strong className="font-mono">{gradebookRow.token || "—"}</strong>
                  </div>
                  <div className="an-drawer-summary-item">
                    <span>Коэфф. CTF</span>
                    <strong>{gradebookRow.ctfCoeff.toFixed(2)}</strong>
                  </div>
                  <div className="an-drawer-summary-item">
                    <span>Посещаемость</span>
                    <strong>{(student.attendancePercent ?? 0).toFixed(1)}%</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="an-empty-state">
                Данные ведомости для выбранного студента отсутствуют.
              </div>
            ))}

          {activeTab === "tests" &&
            (studentTests.length === 0 ? (
              <div className="an-empty-state">У студента нет записей по тестам и КТ.</div>
            ) : (
              <div className="an-drawer-list">
                {studentTests.map((t) => {
                  const meta = getTestStatusMeta(t.status);
                  const max = Number(t.maxScore ?? 0);
                  const pct =
                    t.percentage !== undefined
                      ? Number(t.percentage)
                      : max > 0
                        ? Math.min(100, (Number(t.score ?? 0) / max) * 100)
                        : 0;
                  const scoreText =
                    t.status === "NOT_STARTED" || t.status === "PENDING_REVIEW"
                      ? "—"
                      : max > 0
                        ? `${t.score} / ${max} (${pct.toFixed(1)}%)`
                        : `${t.score} б.`;
                  return (
                    <article key={t.testId} className="an-drawer-item-card">
                      <div className="an-kpi-top">
                        <strong className="an-ctf-task-title">{t.testTitle}</strong>
                        <span className={cn("an-badge", meta.cls)}>{meta.label}</span>
                      </div>
                      <div className="an-drawer-item-meta">
                        <span>
                          Баллы: <strong>{scoreText}</strong>
                        </span>
                        <span>
                          Время:{" "}
                          <strong>
                            {t.status === "IN_PROGRESS" && t.durationSeconds != null
                              ? `${formatDuration(t.durationSeconds)} (идёт)`
                              : formatDuration(t.durationSeconds)}
                          </strong>
                        </span>
                      </div>
                      <div className="an-drawer-item-meta">
                        <span>Начало: {formatDateTime(t.startedAt)}</span>
                        <span>Завершение: {formatDateTime(t.completedAt)}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}

          {activeTab === "challenges" && (
            <div className="space-y-3.5">
              {studentCtfSummaries.length > 0 && (
                <div className="space-y-2.5">
                  {showGroupScopeBadge && (
                    <div className="an-drawer-scope-row">
                      <span className="an-badge ok">
                        Показаны соревнования группы {student.groupName}
                        {hasFilteredOutCompetitions
                          ? ` (${studentCtfSummaries.length} из ${totalCompetitionsCount})`
                          : ""}
                      </span>
                      {studentCtfFilterId && (
                        <button
                          type="button"
                          className="an-link-btn"
                          onClick={() => onChangeStudentCtfFilter("")}
                        >
                          Показать все доступные CTF
                        </button>
                      )}
                    </div>
                  )}

                  <div className="an-drawer-ctf-comps">
                    {studentCtfSummaries.map((comp) => {
                      const isActive = studentCtfFilterId === comp.id;
                      return (
                        <button
                          key={comp.id}
                          type="button"
                          onClick={() => onChangeStudentCtfFilter(isActive ? "" : comp.id)}
                          className={cn("an-drawer-ctf-comp-btn", isActive && "active")}
                        >
                          <div className="an-kpi-top">
                            <span
                              className="text-sm font-semibold"
                              style={{ color: "var(--an-text)" }}
                            >
                              {comp.title}
                            </span>
                            <span
                              className={cn(
                                "an-badge",
                                comp.solvedCount > 0 && comp.solvedCount >= comp.totalCount
                                  ? "ok"
                                  : comp.solvedCount > 0
                                    ? "info"
                                    : "muted",
                              )}
                            >
                              {comp.solvedCount}/{comp.totalCount}
                            </span>
                          </div>
                          <div className="an-drawer-item-meta">
                            <span>
                              Баллы: {comp.scoreAwarded} / {comp.maxScore}
                            </span>
                            <span>{formatDuration(comp.durationSeconds)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="an-drawer-toolbar">
                <div
                  className="an-drawer-status-pills"
                  role="group"
                  aria-label="Фильтр задач по статусу"
                >
                  {statusPills.map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      className={cn(
                        "an-chip-btn",
                        challengeStatusFilter === pill.key && "active",
                      )}
                      aria-pressed={challengeStatusFilter === pill.key}
                      onClick={() => setChallengeStatusFilter(pill.key)}
                    >
                      {pill.label} <span className="an-chip-cnt">({pill.count})</span>
                    </button>
                  ))}
                </div>

                <div className="an-drawer-filter-grid">
                  <div className="an-search-wrap" style={{ width: "100%" }}>
                    <Search className="an-search-icon" aria-hidden="true" />
                    <input
                      aria-label="Поиск задания CTF"
                      className="an-search-input"
                      style={{ width: "100%" }}
                      placeholder="Поиск задания..."
                      value={challengeSearch}
                      onChange={(e) => setChallengeSearch(e.target.value)}
                    />
                  </div>

                  {studentCtfSummaries.length > 0 && (
                    <select
                      aria-label="Фильтр задач студента по CTF"
                      className="an-select-box an-select-box--sm"
                      style={{ width: "100%" }}
                      value={studentCtfFilterId}
                      onChange={(e) => onChangeStudentCtfFilter(e.target.value)}
                    >
                      <option value="">Все доступные CTF</option>
                      {studentCtfSummaries.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    aria-label="Фильтр задач по категории"
                    className="an-select-box an-select-box--sm"
                    style={{ width: "100%" }}
                    value={challengeCategoryFilter}
                    onChange={(e) => setChallengeCategoryFilter(e.target.value)}
                  >
                    <option value="">Все категории</option>
                    {challengeCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Сортировка заданий CTF"
                    className="an-select-box an-select-box--sm"
                    style={{ width: "100%" }}
                    value={challengeSort}
                    onChange={(e) => setChallengeSort(e.target.value as ChallengeSortOption)}
                  >
                    <option value="activity">Сортировка: Сначала с активностью</option>
                    <option value="wrong_first">Сортировка: Сначала с ошибками</option>
                    <option value="solved_first">Сортировка: Сначала решённые</option>
                    <option value="category">Сортировка: По категории (А → Я)</option>
                    <option value="attempts_desc">Сортировка: По попыткам ↓</option>
                    <option value="score_desc">Сортировка: По баллам ↓</option>
                    <option value="title">Сортировка: По названию (А → Я)</option>
                  </select>
                </div>
              </div>

              {filteredAndSortedChallenges.length === 0 ? (
                <div className="an-empty-state">Задания CTF не найдены.</div>
              ) : (
                <div className="an-drawer-list">
                  {filteredAndSortedChallenges.map((c) => {
                    const statusKey = getChallengeStatusKey(c);
                    const statusMeta = getChallengeStatusMeta(statusKey);
                    const taskSignalsCount = signalsByTaskId.get(c.challengeId) ?? 0;

                    return (
                      <article key={c.challengeId} className="an-drawer-item-card">
                        <div className="an-kpi-top">
                          <div className="min-w-0">
                            <strong className="an-ctf-task-title">{c.challengeName}</strong>
                            <div className="an-ctf-task-sub">
                              {c.category && (
                                <span className="an-cat-chip">{c.category}</span>
                              )}
                              {c.competitionTitles && c.competitionTitles.length > 0 && (
                                <span className="an-ctf-task-cat" style={{ marginTop: 0 }}>
                                  {c.competitionTitles.join(", ")}
                                </span>
                              )}
                              {!c.category &&
                                (!c.competitionTitles || c.competitionTitles.length === 0) && (
                                  <span className="an-ctf-task-cat" style={{ marginTop: 0 }}>
                                    —
                                  </span>
                                )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {taskSignalsCount > 0 && (
                              <span className="an-badge warn">
                                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Сигнал ({taskSignalsCount})
                              </span>
                            )}
                            <span className={cn("an-badge", statusMeta.cls)}>
                              {statusMeta.label}
                            </span>
                          </div>
                        </div>

                        <div className="an-drawer-item-meta-row">
                          <div className="an-drawer-item-meta">
                            <span>
                              Баллы:{" "}
                              <strong>
                                {c.solved
                                  ? `${c.scoreAwarded} / ${c.maxScore}`
                                  : `— / ${c.maxScore}`}
                              </strong>
                            </span>
                            <span>
                              Попыток: <strong>{c.attemptsCount}</strong>
                            </span>
                            <span>
                              Затрачено: <strong>{formatDuration(c.durationSeconds)}</strong>
                            </span>
                          </div>
                          {c.attemptsCount > 0 && (
                            <button
                              type="button"
                              className="an-jump-attempts-btn"
                              onClick={() => handleJumpToTaskAttempts(c)}
                            >
                              <span>Попытки ({c.attemptsCount})</span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div className="an-drawer-item-meta">
                          <span>Начало: {formatDateTime(c.startedAt)}</span>
                          <span>Решение: {formatDateTime(c.solvedAt)}</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "attempts" && (
            <div className="space-y-3">
              {attemptTaskFilter && (
                <div className="an-task-filter-banner">
                  <span>
                    Фильтр по задаче: <strong>{attemptTaskFilter.title}</strong>
                  </span>
                  <button
                    type="button"
                    className="an-link-btn"
                    onClick={() => setAttemptTaskFilter(null)}
                  >
                    Сбросить
                  </button>
                </div>
              )}

              <div className="an-drawer-toolbar">
                <div className="an-attempts-controls-top">
                  <div className="an-attempts-search-and-res">
                    <div className="an-search-wrap" style={{ width: "100%" }}>
                      <Search className="an-search-icon" aria-hidden="true" />
                      <input
                        aria-label="Поиск по заданию или флагу"
                        className="an-search-input"
                        style={{ width: "100%" }}
                        placeholder="Название задания, соревнования или флаг"
                        value={attemptSearch}
                        onChange={(e) => setAttemptSearch(e.target.value)}
                      />
                    </div>

                    <div
                      className="an-seg-pills"
                      role="group"
                      aria-label="Фильтр результата"
                    >
                      <button
                        type="button"
                        className={cn(
                          "an-seg-pill",
                          attemptResultFilter === "all" && "active",
                        )}
                        aria-pressed={attemptResultFilter === "all"}
                        onClick={() => setAttemptResultFilter("all")}
                      >
                        Все
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "an-seg-pill",
                          attemptResultFilter === "correct" && "active",
                        )}
                        aria-pressed={attemptResultFilter === "correct"}
                        onClick={() => setAttemptResultFilter("correct")}
                      >
                        Верно
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "an-seg-pill",
                          attemptResultFilter === "incorrect" && "active",
                        )}
                        aria-pressed={attemptResultFilter === "incorrect"}
                        onClick={() => setAttemptResultFilter("incorrect")}
                      >
                        Неверно
                      </button>
                    </div>
                  </div>

                  <div className="an-attempts-badges">
                    <span className="an-badge info">Попыток: {filteredAttempts.length}</span>
                    {flaggedCount > 0 && (
                      <button
                        type="button"
                        className={cn("an-badge-btn", onlySignals && "active")}
                        aria-pressed={onlySignals}
                        onClick={() => setOnlySignals((prev) => !prev)}
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Сигналов: {flaggedCount}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="an-btn-ghost"
                      style={{ height: 32, padding: "0 10px", fontSize: 12 }}
                      disabled={isAttemptsLoading}
                      onClick={() => void loadAttempts(student.id)}
                    >
                      <RefreshCw
                        className={cn("h-3.5 w-3.5 shrink-0", isAttemptsLoading && "animate-spin")}
                        aria-hidden="true"
                      />
                      <span>Обновить</span>
                    </button>
                  </div>
                </div>

                <div className="an-drawer-filter-grid an-drawer-filter-grid--2">
                  <select
                    aria-label="Фильтр попыток по соревнованию"
                    className="an-select-box an-select-box--sm"
                    style={{ width: "100%" }}
                    value={attemptCompetitionFilter}
                    onChange={(e) => setAttemptCompetitionFilter(e.target.value)}
                  >
                    <option value="">Все доступные соревнования</option>
                    {attemptCompetitions.map((comp) => (
                      <option key={comp.id} value={comp.id}>
                        {comp.title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Фильтр попыток по категории"
                    className="an-select-box an-select-box--sm"
                    style={{ width: "100%" }}
                    value={attemptCategoryFilter}
                    onChange={(e) => setAttemptCategoryFilter(e.target.value)}
                  >
                    <option value="">Все категории</option>
                    {attemptCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isAttemptsLoading ? (
                <div className="an-empty-state">Загружаем попытки...</div>
              ) : attemptsError ? (
                <div role="alert" className="an-attempts-error">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 mt-0.5"
                      style={{ color: "var(--an-red-text)" }}
                      aria-hidden="true"
                    />
                    <span>{attemptsError}</span>
                  </div>
                  <button
                    type="button"
                    className="an-btn-ghost"
                    style={{ height: 32, padding: "0 10px", fontSize: 12 }}
                    onClick={() => void loadAttempts(student.id)}
                  >
                    Повторить
                  </button>
                </div>
              ) : filteredAttempts.length === 0 ? (
                <div className="an-empty-state">
                  {attempts.length === 0
                    ? "У студента пока нет отправленных попыток."
                    : "По заданным фильтрам попытки не найдены."}
                </div>
              ) : (
                <div className="an-attempts-table-wrap">
                  <table className="an-table an-attempts-table">
                    <thead>
                      <tr>
                        <th>Время</th>
                        <th>Задание</th>
                        <th>Отправленный флаг</th>
                        <th>Результат</th>
                        <th className="r">Баллы</th>
                        <th>Сигналы</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAttempts.map((attempt) => {
                        const resolvedCategory = (
                          attempt.taskCategory ||
                          challengeCategoryMap.get(attempt.taskId) ||
                          ""
                        ).trim();
                        return (
                          <tr key={attempt.id}>
                            <td
                              style={{
                                whiteSpace: "nowrap",
                                color: "var(--an-text-sec)",
                                fontSize: 12,
                              }}
                            >
                              {formatAttemptTimestamp(attempt.submittedAt)}
                            </td>
                            <td>
                              <div className="an-ctf-task-title" style={{ fontSize: 13 }}>
                                {attempt.taskTitle}
                              </div>
                              <div className="an-ctf-task-sub">
                                {resolvedCategory && (
                                  <span className="an-cat-chip">{resolvedCategory}</span>
                                )}
                                {attempt.competitionTitle && (
                                  <span className="an-ctf-task-cat" style={{ marginTop: 0 }}>
                                    {attempt.competitionTitle}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <code className="an-flag-code">
                                {attempt.submittedFlag || "—"}
                              </code>
                            </td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              {attempt.isCorrect ? (
                                <span className="an-badge ok">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Верно
                                </span>
                              ) : (
                                <span className="an-badge bad">
                                  <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Неверно
                                </span>
                              )}
                            </td>
                            <td className="r">
                              <strong className="an-num-main">{attempt.scoreAwarded ?? 0}</strong>
                            </td>
                            <td>
                              {attempt.signals && attempt.signals.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {attempt.signals.map((sig) => (
                                    <span key={sig} className="an-badge warn">
                                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      {sig}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span style={{ color: "var(--an-text-muted)", fontSize: 12 }}>
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
