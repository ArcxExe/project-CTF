import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, PlusCircle, UserPlus, XCircle } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { studentsApi } from "@/shared/api/services/students";
import type { Student } from "@/shared/types/models";
import { adminTestsApi } from "@/shared/api/services/tests";
import type {
  AdminQuizAnswerReviewItem,
  AdminQuizAttemptReview,
  AdminQuizAttemptSummary,
  CtfTest,
  QuizReviewAnswerInput,
  TestStudentAttemptGrant,
} from "@/shared/api/services/tests";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface QuizReviewModalProps {
  open: boolean;
  test: CtfTest | null;
  onClose: () => void;
  onReviewUpdated?: () => void;
}

interface DraftAnswerGrade {
  isCorrect: boolean | null;
  awardedPoints: string;
  comment: string;
  touched: boolean;
}

const formatDateTime = (value?: string | null): string => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const roundTwo = (value: number): number => Math.round(value * 100) / 100;

const initDrafts = (review: AdminQuizAttemptReview): Record<string, DraftAnswerGrade> => {
  const drafts: Record<string, DraftAnswerGrade> = {};
  for (const item of review.answers) {
    drafts[item.questionId] = {
      isCorrect:
        item.manualIsCorrect !== null && item.manualIsCorrect !== undefined
          ? item.manualIsCorrect
          : item.autoIsCorrect ?? null,
      awardedPoints: String(item.awardedPoints ?? 0),
      comment: item.manualComment ?? "",
      touched: item.manuallyGraded,
    };
  }
  return drafts;
};

export const QuizReviewModal = ({ open, test, onClose, onReviewUpdated }: QuizReviewModalProps) => {
  const { push } = useToastStore();

  const [activeTab, setActiveTab] = useState<"attempts" | "review">("attempts");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING_REVIEW" | "COMPLETED">("ALL");
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");

  const [attempts, setAttempts] = useState<AdminQuizAttemptSummary[]>([]);
  const [isAttemptsLoading, setIsAttemptsLoading] = useState(false);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const [review, setReview] = useState<AdminQuizAttemptReview | null>(null);
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftAnswerGrade>>({});
  const [reviewComment, setReviewComment] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [isGrantPanelOpen, setIsGrantPanelOpen] = useState(false);
  const [isGrantsLoading, setIsGrantsLoading] = useState(false);
  const [isGranting, setIsGranting] = useState(false);
  const [grants, setGrants] = useState<TestStudentAttemptGrant[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [grantStudentId, setGrantStudentId] = useState("");
  const [grantStudentSearch, setGrantStudentSearch] = useState("");

  const loadAttempts = useCallback(async () => {
    if (!test) return;
    setIsAttemptsLoading(true);
    try {
      const data = await adminTestsApi.getAttemptSummaries(test.id, {
        status: statusFilter,
        search,
      });
      setAttempts(data);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить попытки",
        variant: "error",
      });
    } finally {
      setIsAttemptsLoading(false);
    }
  }, [test, statusFilter, search, push]);

  const loadReview = useCallback(
    async (attemptId: string) => {
      setIsReviewLoading(true);
      try {
        const data = await adminTestsApi.getAttemptReview(attemptId);
        setReview(data);
        setDrafts(initDrafts(data));
        setReviewComment(data.reviewComment ?? "");
      } catch (error) {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить ответы студента",
          variant: "error",
        });
      } finally {
        setIsReviewLoading(false);
      }
    },
    [push],
  );

  useEffect(() => {
    if (open && test) {
      setActiveTab("attempts");
      setSelectedAttemptId(null);
      setReview(null);
      setDrafts({});
      setReviewComment("");
      setGroupFilter("");
      setIsGrantPanelOpen(false);
      setGrantStudentId("");
      setGrantStudentSearch("");
      void loadAttempts();
    }
  }, [open, test?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadGrantsData = useCallback(async () => {
    if (!test) return;
    setIsGrantsLoading(true);
    try {
      const [grantRows, studentRows] = await Promise.all([
        adminTestsApi.getAttemptGrants(test.id),
        allStudents.length > 0 ? Promise.resolve(allStudents) : studentsApi.getAll(),
      ]);
      setGrants(grantRows);
      if (allStudents.length === 0) {
        setAllStudents(studentRows);
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить выданные попытки",
        variant: "error",
      });
    } finally {
      setIsGrantsLoading(false);
    }
  }, [test, allStudents, push]);

  const handleToggleGrantPanel = () => {
    const next = !isGrantPanelOpen;
    setIsGrantPanelOpen(next);
    if (next) {
      void loadGrantsData();
    }
  };

  const handleGrantAttempt = async (
    studentId: string,
    studentName: string,
    payload: { delta?: number; extraAttempts?: number } = { delta: 1 },
  ) => {
    if (!test || isGranting) return;
    setIsGranting(true);
    try {
      await adminTestsApi.grantExtraAttempt(test.id, studentId, payload);
      push({
        title:
          payload.extraAttempts === 0
            ? `Доп. попытки сброшены: ${studentName}`
            : `Выдана дополнительная попытка студенту ${studentName}`,
        variant: "success",
      });
      await loadAttempts();
      if (review && review.studentId === studentId) {
        await loadReview(review.attemptId);
      }
      if (isGrantPanelOpen) {
        const grantRows = await adminTestsApi.getAttemptGrants(test.id);
        setGrants(grantRows);
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить попытки студента",
        variant: "error",
      });
    } finally {
      setIsGranting(false);
    }
  };

  const filteredGrantStudents = useMemo(() => {
    const q = grantStudentSearch.trim().toLowerCase();
    if (!q) return allStudents.slice(0, 50);
    return allStudents
      .filter((s) => {
        const name = (s.fullName || "").toLowerCase();
        const code = (s.studentCode || "").toLowerCase();
        return name.includes(q) || code.includes(q);
      })
      .slice(0, 50);
  }, [allStudents, grantStudentSearch]);

  useEffect(() => {
    if (open && test) {
      void loadAttempts();
    }
  }, [statusFilter, search, loadAttempts, open, test]);

  const availableGroups = useMemo(() => {
    const names = new Set<string>();
    for (const a of attempts) {
      if (a.groupName) names.add(a.groupName);
    }
    return Array.from(names).sort();
  }, [attempts]);

  const visibleAttempts = useMemo(() => {
    if (!groupFilter) return attempts;
    return attempts.filter((a) => a.groupName === groupFilter);
  }, [attempts, groupFilter]);

  const handleSelectAttempt = (attemptId: string) => {
    setSelectedAttemptId(attemptId);
    setActiveTab("review");
    void loadReview(attemptId);
  };

  const setAnswerVerdict = (item: AdminQuizAnswerReviewItem, isCorrect: boolean) => {
    setDrafts((prev) => ({
      ...prev,
      [item.questionId]: {
        ...(prev[item.questionId] ?? { comment: "" }),
        isCorrect,
        awardedPoints: String(isCorrect ? item.maxPoints : 0),
        comment: prev[item.questionId]?.comment ?? "",
        touched: true,
      },
    }));
  };

  const setAnswerPoints = (item: AdminQuizAnswerReviewItem, rawValue: string) => {
    const parsed = Number(rawValue);
    setDrafts((prev) => {
      const current = prev[item.questionId] ?? {
        isCorrect: null,
        awardedPoints: "0",
        comment: "",
        touched: false,
      };
      return {
        ...prev,
        [item.questionId]: {
          ...current,
          awardedPoints: rawValue,
          isCorrect: Number.isFinite(parsed) ? parsed > 0 : current.isCorrect,
          touched: true,
        },
      };
    });
  };

  const setAnswerComment = (questionId: string, comment: string) => {
    setDrafts((prev) => ({
      ...prev,
      [questionId]: {
        ...(prev[questionId] ?? { isCorrect: null, awardedPoints: "0", touched: false }),
        comment,
      },
    }));
  };

  const liveTotalScore = useMemo(() => {
    if (!review) return 0;
    const sum = review.answers.reduce((acc, item) => {
      const raw = drafts[item.questionId]?.awardedPoints;
      const num = raw !== undefined ? Number(raw) : item.awardedPoints;
      return acc + (Number.isFinite(num) && num >= 0 ? num : 0);
    }, 0);
    return roundTwo(sum);
  }, [review, drafts]);

  const remainingUngradedTextCount = useMemo(() => {
    if (!review) return 0;
    return review.answers.filter(
      (item) => item.type === "TEXT" && !drafts[item.questionId]?.touched,
    ).length;
  }, [review, drafts]);

  const handleSave = async (finalize: boolean) => {
    if (!review) return;

    const answersPayload: QuizReviewAnswerInput[] = [];
    for (const item of review.answers) {
      const draft = drafts[item.questionId];
      if (!draft) continue;

      if (draft.touched) {
        const pts = Number(draft.awardedPoints);
        if (!Number.isFinite(pts) || pts < 0) {
          push({
            title: `Некорректный балл для вопроса «${item.text}» (должно быть число >= 0)`,
            variant: "error",
          });
          return;
        }
        answersPayload.push({
          questionId: item.questionId,
          isCorrect: draft.isCorrect,
          awardedPoints: roundTwo(pts),
          comment: draft.comment,
        });
      } else if (draft.comment !== (item.manualComment ?? "")) {
        answersPayload.push({
          questionId: item.questionId,
          comment: draft.comment,
        });
      }
    }

    setIsSaving(true);
    try {
      const updated = await adminTestsApi.saveAttemptReview(review.attemptId, {
        answers: answersPayload,
        reviewComment,
        finalize,
      });
      setReview(updated);
      setDrafts(initDrafts(updated));
      setReviewComment(updated.reviewComment ?? "");
      push({
        title: finalize ? "Проверка сохранена и балл обновлён" : "Черновик проверки сохранён",
        variant: "success",
      });
      await loadAttempts();
      onReviewUpdated?.();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить проверку",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      size="xl"
      title={`Проверка ответов: ${test?.title || ""}`}
      onClose={onClose}
    >
      <div
        role="tablist"
        aria-label="Разделы проверки ответов"
        className="mb-4 grid grid-cols-2 gap-1.5 rounded-sm border border-border bg-muted p-1 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "attempts"}
          onClick={() => setActiveTab("attempts")}
          className={cn(
            "min-h-[40px] rounded-sm px-3 py-2 text-sm font-medium transition-colors",
            activeTab === "attempts"
              ? "bg-surface text-foreground shadow-soft"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Попытки ({visibleAttempts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "review"}
          onClick={() => setActiveTab("review")}
          className={cn(
            "min-h-[40px] rounded-sm px-3 py-2 text-sm font-medium transition-colors",
            activeTab === "review"
              ? "bg-surface text-foreground shadow-soft"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Проверка ответа
        </button>
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:max-h-[75dvh] lg:grid-cols-[0.95fr_1.45fr] lg:grid-rows-[minmax(0,1fr)] lg:gap-6 lg:overflow-hidden">
        {/* Left pane: Attempts list */}
        <div
          className={cn(
            "min-h-0 min-w-0 flex-col gap-3 lg:max-h-[75dvh] lg:border-r lg:border-border lg:pr-5",
            activeTab === "attempts" ? "flex" : "hidden lg:flex",
          )}
        >
          <div className="shrink-0 space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="ui-field min-w-0">
                <span className="ui-field__label">Статус</span>
                <select
                  aria-label="Фильтр статуса попыток"
                  className="ui-input"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "ALL" | "PENDING_REVIEW" | "COMPLETED")
                  }
                >
                  <option value="ALL">Все сданные</option>
                  <option value="PENDING_REVIEW">На проверке</option>
                  <option value="COMPLETED">Проверено</option>
                </select>
              </label>
              <label className="ui-field min-w-0">
                <span className="ui-field__label">Группа</span>
                <select
                  aria-label="Фильтр по группе"
                  className="ui-input"
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                >
                  <option value="">Все группы</option>
                  {availableGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Input
              label="Поиск студента"
              placeholder="ФИО или код..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="space-y-2 rounded-sm border border-border bg-muted/50 p-2.5">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-expanded={isGrantPanelOpen}
                onClick={handleToggleGrantPanel}
              >
                <span className="inline-flex items-center gap-1.5">
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Выдать попытку студенту</span>
                </span>
                <span>{isGrantPanelOpen ? "Скрыть" : "Открыть"}</span>
              </button>
              {isGrantPanelOpen && (
                <div className="space-y-2 border-t border-border pt-2">
                  {isGrantsLoading ? (
                    <Loader label="Загрузка..." />
                  ) : (
                    <>
                      <input
                        type="search"
                        aria-label="Поиск студента для выдачи попытки"
                        className="ui-input min-h-[34px] text-xs"
                        placeholder="ФИО или шифр студента..."
                        value={grantStudentSearch}
                        onChange={(e) => setGrantStudentSearch(e.target.value)}
                      />
                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <select
                          aria-label="Выберите студента"
                          className="ui-input min-h-[34px] flex-1 text-xs"
                          value={grantStudentId}
                          onChange={(e) => setGrantStudentId(e.target.value)}
                        >
                          <option value="">Выберите студента...</option>
                          {filteredGrantStudents.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.fullName} {s.studentCode ? `(${s.studentCode})` : ""}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!grantStudentId || isGranting}
                          onClick={() => {
                            const selected = allStudents.find((s) => s.id === grantStudentId);
                            if (selected) {
                              void handleGrantAttempt(selected.id, selected.fullName, { delta: 1 });
                            }
                          }}
                        >
                          +1 попытка
                        </Button>
                      </div>
                      {grants.length > 0 && (
                        <ul className="max-h-36 space-y-1.5 overflow-y-auto pt-1">
                          {grants.map((g) => (
                            <li
                              key={g.studentId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-medium text-foreground">{g.studentName}</span>
                                <span className="ml-1.5 text-muted-foreground tabular-nums">
                                  (+{g.extraAttempts} · {g.usedAttempts}/{g.allowedAttempts})
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isGranting}
                                  className="rounded-sm border border-border px-1.5 py-0.5 font-semibold text-primary hover:bg-muted disabled:opacity-50"
                                  onClick={() =>
                                    void handleGrantAttempt(g.studentId, g.studentName, { delta: 1 })
                                  }
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  disabled={isGranting}
                                  className="rounded-sm border border-border px-1.5 py-0.5 font-semibold text-danger hover:bg-muted disabled:opacity-50"
                                  onClick={() =>
                                    void handleGrantAttempt(g.studentId, g.studentName, {
                                      extraAttempts: 0,
                                    })
                                  }
                                >
                                  Сбросить
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-2 lg:overflow-y-auto lg:pr-1">
            {isAttemptsLoading ? (
              <Loader label="Загрузка попыток..." />
            ) : visibleAttempts.length > 0 ? (
              visibleAttempts.map((item) => {
                const isSelected = item.attemptId === selectedAttemptId;
                const isPending = item.status === "PENDING_REVIEW";
                return (
                  <button
                    key={item.attemptId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectAttempt(item.attemptId)}
                    className={cn(
                      "w-full rounded-sm border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-2 border-primary bg-muted"
                        : "border-border bg-surface hover:bg-surface-hover",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {item.studentName}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {item.groupName ? `${item.groupName} · ` : ""}
                          {item.studentCode}
                        </div>
                      </div>
                      <Badge tone={isPending ? "warning" : "success"} className="shrink-0">
                        {isPending ? "На проверке" : "Проверено"}
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="font-medium text-foreground">
                        {isPending ? "Балл: —" : `Балл: ${item.score ?? 0} / ${item.maxScore}`}
                      </span>
                      <span className="text-muted-foreground">
                        Попытка #{item.attemptNumber ?? 1}
                        {(item.allowedAttempts ?? 1) > 1 || (item.usedAttempts ?? 1) > 1
                          ? ` (${item.usedAttempts ?? 1}/${item.allowedAttempts ?? 1})`
                          : ""}
                        {(item.extraAttempts ?? 0) > 0 ? ` +${item.extraAttempts}` : ""}
                      </span>
                      {item.ungradedQuestionsCount > 0 && (
                        <span className="font-semibold text-warning">
                          Не проверено: {item.ungradedQuestionsCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Сданных попыток пока нет.
              </div>
            )}
          </div>
        </div>

        {/* Right pane: Selected attempt grading */}
        <div
          className={cn(
            "min-h-0 min-w-0 flex-col gap-3 lg:max-h-[75dvh]",
            activeTab === "review" ? "flex" : "hidden lg:flex",
          )}
        >
          {isReviewLoading ? (
            <Loader label="Загрузка ответов..." />
          ) : !review ? (
            <div className="flex flex-1 items-center justify-center rounded-sm border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Выберите попытку студента слева, чтобы проверить ответы и выставить баллы.
            </div>
          ) : (
            <>
              <div className="shrink-0 space-y-2 border-b border-border pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-base font-semibold text-foreground">
                      {review.studentName}
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      {review.groupName ? `${review.groupName} · ` : ""}
                      {review.studentCode} · Сдано: {formatDateTime(review.completedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral" className="tabular-nums">
                      Попытка #{review.attemptNumber ?? 1} ({review.usedAttempts ?? 1}/
                      {review.allowedAttempts ?? 1})
                    </Badge>
                    <Badge tone={review.status === "PENDING_REVIEW" ? "warning" : "success"}>
                      {review.status === "PENDING_REVIEW" ? "На проверке" : "Проверено"}
                    </Badge>
                    <Badge tone="info" className="tabular-nums">
                      Итого: {liveTotalScore} / {review.maxScore}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={isGranting}
                      onClick={() =>
                        void handleGrantAttempt(review.studentId, review.studentName, { delta: 1 })
                      }
                    >
                      <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>+1 попытка</span>
                    </Button>
                  </div>
                </div>

                {review.hasManualKtOverride && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-sm border border-amber-500/40 bg-amber-500/[0.12] px-3 py-2 text-xs font-medium text-warning"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      У студента в ведомости включён ручной override для КТ{review.ktNumber ?? ""}:
                      изменение балла попытки не перезапишет ручную оценку в ведомости.
                    </span>
                  </div>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-3 lg:overflow-y-auto lg:pr-1">
                {review.answers.map((item, idx) => {
                  const draft = drafts[item.questionId] ?? {
                    isCorrect: null,
                    awardedPoints: String(item.awardedPoints ?? 0),
                    comment: item.manualComment ?? "",
                    touched: item.manuallyGraded,
                  };
                  const isText = item.type === "TEXT";
                  const selectedLower = new Set(
                    (item.selectedOptionIds || []).map((id) => id.toLowerCase()),
                  );

                  return (
                    <div
                      key={item.questionId}
                      className="space-y-3 rounded-sm border border-border bg-bg p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold uppercase tracking-wider text-primary tabular-nums">
                            {idx + 1}. {isText ? "TEXT · Свободный ответ" : item.type} · Макс:{" "}
                            {item.maxPoints} б.
                          </div>
                          <div className="mt-1 break-words text-sm font-medium text-foreground">
                            {item.text}
                          </div>
                          {item.description && item.description.trim().length > 0 && (
                            <div className="mt-2 rounded-sm border border-border/60 bg-surface/60 px-3 py-2 text-sm">
                              <MarkdownContent content={item.description} compact />
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          {!isText && (
                            <Badge tone="neutral" className="tabular-nums">
                              Авто: {item.autoPoints} б.
                            </Badge>
                          )}
                          {draft.touched ? (
                            <Badge tone="info">Вручную</Badge>
                          ) : isText ? (
                            <Badge tone="warning">
                              <Clock className="mr-1 h-3 w-3" aria-hidden="true" />
                              Не проверено
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      {isText ? (
                        <div className="whitespace-pre-wrap break-words rounded-sm border border-border bg-surface p-3 text-sm text-foreground">
                          {item.textAnswer ? (
                            item.textAnswer
                          ) : (
                            <span className="text-muted-foreground">Ответ не дан</span>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {item.options.map((opt) => {
                            const isPicked = selectedLower.has(opt.id.toLowerCase());
                            return (
                              <div
                                key={opt.id}
                                className={cn(
                                  "flex flex-wrap items-center justify-between gap-2 rounded-sm border px-2.5 py-1.5 text-xs",
                                  isPicked && opt.isCorrect
                                    ? "border-emerald-500/40 bg-emerald-500/[0.08]"
                                    : isPicked && !opt.isCorrect
                                      ? "border-red-500/40 bg-red-500/[0.08]"
                                      : opt.isCorrect
                                        ? "border-emerald-500/30 bg-surface"
                                        : "border-border bg-surface",
                                )}
                              >
                                <span className="text-foreground">
                                  {item.type === "SEQUENCE" && opt.sequenceOrder != null
                                    ? `[${opt.sequenceOrder}] `
                                    : ""}
                                  {opt.text}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {isPicked && <Badge tone="info">Ответ студента</Badge>}
                                  {opt.isCorrect && <Badge tone="success">Эталон</Badge>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[auto_140px_1fr] sm:items-end">
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={draft.isCorrect === true && draft.touched ? "primary" : "secondary"}
                            onClick={() => setAnswerVerdict(item, true)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Правильно</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={draft.isCorrect === false && draft.touched ? "danger" : "secondary"}
                            onClick={() => setAnswerVerdict(item, false)}
                          >
                            <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Неправильно</span>
                          </Button>
                        </div>

                        <label className="ui-field min-w-0">
                          <span className="ui-field__label">Баллы за ответ</span>
                          <input
                            type="number"
                            min={0}
                            step={0.25}
                            aria-label={`Баллы за ответ на вопрос ${idx + 1}`}
                            className="ui-input tabular-nums"
                            value={draft.awardedPoints}
                            onChange={(e) => setAnswerPoints(item, e.target.value)}
                          />
                        </label>

                        <Input
                          label="Комментарий к ответу"
                          placeholder="Необязательно..."
                          value={draft.comment}
                          onChange={(e) => setAnswerComment(item.questionId, e.target.value)}
                        />
                      </div>
                    </div>
                  );
                })}

                <div className="space-y-1.5 border-t border-dashed border-border pt-3">
                  <label className="ui-field w-full">
                    <span className="ui-field__label">Общий комментарий к попытке</span>
                    <textarea
                      className="ui-input min-h-[72px] resize-y"
                      rows={2}
                      maxLength={4000}
                      placeholder="Необязательно..."
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="shrink-0 space-y-2 border-t border-border pt-3">
                {review.status === "PENDING_REVIEW" && remainingUngradedTextCount > 0 && (
                  <p className="text-xs font-medium text-warning">
                    Осталось оценить текстовых вопросов: {remainingUngradedTextCount}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {review.status === "PENDING_REVIEW" ? (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isSaving}
                        onClick={() => void handleSave(false)}
                      >
                        Сохранить черновик
                      </Button>
                      <Button
                        type="button"
                        disabled={isSaving || remainingUngradedTextCount > 0}
                        onClick={() => void handleSave(true)}
                      >
                        {isSaving ? "Сохранение..." : "Завершить проверку"}
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSave(true)}
                    >
                      {isSaving ? "Сохранение..." : "Сохранить изменения"}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
