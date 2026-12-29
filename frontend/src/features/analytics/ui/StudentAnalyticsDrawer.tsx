import { useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type {
  StudentAnalytics,
  StudentChallengeAnalytics,
  StudentTestAnalytics,
} from "@/shared/api/services/analytics";
import type { GradebookRowDto } from "@/shared/api/services/gradebook";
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

export type DrawerSubTab = "gradebook" | "tests" | "challenges";

interface StudentAnalyticsDrawerProps {
  student: StudentAnalytics | null;
  gradebookRow: GradebookRowDto | null;
  studentTests: StudentTestAnalytics[];
  studentChallenges: StudentChallengeAnalytics[];
  studentCtfSummaries: StudentCtfSummaryItem[];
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

export const StudentAnalyticsDrawer = ({
  student,
  gradebookRow,
  studentTests,
  studentChallenges,
  studentCtfSummaries,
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

  if (!student) return null;

  const grade = student.numericGrade ?? (student.recommendedGrade !== "Н/Д" ? Number(student.recommendedGrade) : 2);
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
              <span className={cn("an-badge", grade >= 4 ? (grade === 5 ? "ok" : "info") : grade === 3 ? "warn" : "bad")}>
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

          <div
            role="tablist"
            aria-label="Детализация по студенту"
            className="an-seg-pills"
            style={{ width: "fit-content", flexWrap: "wrap" }}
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
          </div>

          {activeTab === "gradebook" && (
            gradebookRow ? (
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
                        <div
                          key={n}
                          className={cn("an-lr-tile", accepted && "done")}
                        >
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
                      <div
                        key={kt.n}
                        className={cn("an-lr-tile", kt.score > 0 && "done")}
                      >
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
            )
          )}

          {activeTab === "tests" && (
            studentTests.length === 0 ? (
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
            )
          )}

          {activeTab === "challenges" && (
            <div className="space-y-4">
              {studentCtfSummaries.length > 0 && (
                <div className="space-y-3">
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

                  <select
                    aria-label="Фильтр задач студента по CTF"
                    className="an-select-box an-select-box--sm"
                    value={studentCtfFilterId}
                    onChange={(e) => onChangeStudentCtfFilter(e.target.value)}
                  >
                    <option value="">Все соревнования CTF</option>
                    {studentCtfSummaries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {studentChallenges.length === 0 ? (
                <div className="an-empty-state">Задания CTF не найдены.</div>
              ) : (
                <div className="an-drawer-list">
                  {studentChallenges.map((c) => (
                    <article key={c.challengeId} className="an-drawer-item-card">
                      <div className="an-kpi-top">
                        <div className="min-w-0">
                          <strong className="an-ctf-task-title">{c.challengeName}</strong>
                          <div className="an-ctf-task-cat">
                            {[c.category, c.competitionTitles?.join(", ")]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </div>
                        </div>
                        <span
                          className={cn(
                            "an-badge",
                            c.solved ? "ok" : c.attemptsCount > 0 ? "info" : "muted",
                          )}
                        >
                          {c.solved
                            ? "Решено"
                            : c.attemptsCount > 0
                              ? "Есть попытки"
                              : "Не приступал"}
                        </span>
                      </div>
                      <div className="an-drawer-item-meta">
                        <span>
                          Баллы:{" "}
                          <strong>
                            {c.solved ? `${c.scoreAwarded} / ${c.maxScore}` : `— / ${c.maxScore}`}
                          </strong>
                        </span>
                        <span>Попыток: {c.attemptsCount}</span>
                        <span>Затрачено: {formatDuration(c.durationSeconds)}</span>
                      </div>
                      <div className="an-drawer-item-meta">
                        <span>Начало: {formatDateTime(c.startedAt)}</span>
                        <span>Решение: {formatDateTime(c.solvedAt)}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
