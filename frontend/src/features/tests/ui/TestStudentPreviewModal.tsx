import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Clock, Eye, ListChecks, RotateCcw, Target } from "lucide-react";
import { adminTestsApi } from "@/shared/api/services/tests";
import type { CtfTest, QuizQuestion } from "@/shared/api/services/tests";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";

const MAX_TEXT_ANSWER_LENGTH = 10000;

export interface TestStudentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  test: Pick<
    CtfTest,
    "id" | "title" | "description" | "timeLimitMinutes" | "passingScore" | "type" | "ktNumber"
  > | null;
  questions?: QuizQuestion[];
}

const getSequenceOrder = (question: QuizQuestion, currentIds: string[] | undefined): string[] => {
  const validIds = question.options.map((o) => o.id);
  if (currentIds && currentIds.length === validIds.length) {
    const validSet = new Set(validIds);
    if (currentIds.every((id) => validSet.has(id))) {
      return currentIds;
    }
  }
  return validIds;
};

export const TestStudentPreviewModal = ({
  open,
  onClose,
  test,
  questions: providedQuestions,
}: TestStudentPreviewModalProps) => {
  const [loadedQuestions, setLoadedQuestions] = useState<QuizQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [sequenceInputs, setSequenceInputs] = useState<Record<string, string>>({});
  const [viewMode, setViewMode] = useState<"step" | "all">("step");
  const [activeIndex, setActiveIndex] = useState(0);

  const questions = providedQuestions ?? loadedQuestions;

  useEffect(() => {
    if (!open || !test) {
      return;
    }
    setAnswers({});
    setSequenceInputs({});
    setActiveIndex(0);
    setLoadError(null);

    if (providedQuestions) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    void adminTestsApi
      .getAdminQuestions(test.id)
      .then((rows) => {
        if (!cancelled) {
          setLoadedQuestions(rows);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Не удалось загрузить вопросы теста");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, test, providedQuestions]);

  const maxScore = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0),
    [questions],
  );

  const isQuestionAnswered = (q: QuizQuestion): boolean =>
    q.type === "TEXT"
      ? (answers[q.id]?.[0]?.trim().length ?? 0) > 0
      : (answers[q.id]?.length ?? 0) > 0;

  const answeredCount = questions.filter(isQuestionAnswered).length;

  const handleRadioChange = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: [optionId] }));
  };

  const handleCheckboxChange = (questionId: string, optionId: string) => {
    setAnswers((prev) => {
      const current = prev[questionId] ?? [];
      const next = current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId];
      return { ...prev, [questionId]: next };
    });
  };

  const applySequenceOrder = (question: QuizQuestion, orderedIds: string[]) => {
    setAnswers((prev) => ({ ...prev, [question.id]: orderedIds }));
    const numbered = orderedIds
      .map((id) => question.options.findIndex((o) => o.id === id) + 1)
      .filter((num) => num > 0)
      .join(", ");
    setSequenceInputs((prev) => ({ ...prev, [question.id]: numbered }));
  };

  const handleSequenceMove = (question: QuizQuestion, fromIndex: number, toIndex: number) => {
    const orderedIds = [...getSequenceOrder(question, answers[question.id])];
    if (toIndex < 0 || toIndex >= orderedIds.length) return;
    const [moved] = orderedIds.splice(fromIndex, 1);
    orderedIds.splice(toIndex, 0, moved);
    applySequenceOrder(question, orderedIds);
  };

  const handleSequenceInputChange = (question: QuizQuestion, raw: string) => {
    setSequenceInputs((prev) => ({ ...prev, [question.id]: raw }));
    const numbers = raw
      .split(/[\s,;]+/)
      .map((part) => Number(part))
      .filter((num) => Number.isInteger(num) && num >= 1 && num <= question.options.length);
    const unique = Array.from(new Set(numbers));
    if (unique.length === question.options.length) {
      const orderedIds = unique.map((num) => question.options[num - 1].id);
      setAnswers((prev) => ({ ...prev, [question.id]: orderedIds }));
    }
  };

  const handleResetLocalAnswers = () => {
    setAnswers({});
    setSequenceInputs({});
  };

  if (!test) {
    return null;
  }

  const safeActiveIndex = Math.min(activeIndex, Math.max(0, questions.length - 1));
  const visibleQuestions =
    viewMode === "all"
      ? questions.map((q, index) => ({ question: q, index }))
      : questions.length > 0
        ? [{ question: questions[safeActiveIndex], index: safeActiveIndex }]
        : [];

  return (
    <Modal open={open} size="xl" title={`Предпросмотр теста: ${test.title}`} onClose={onClose}>
      <div className="space-y-4">
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-4 py-3 text-sm font-medium text-warning"
        >
          <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Режим предпросмотра — глазами студента (попытка не создаётся, ответы не сохраняются)
          </span>
        </div>

        <div className="space-y-3 rounded-sm border border-border bg-muted/40 p-3.5">
          {test.description && test.description.trim().length > 0 && (
            <div className="text-sm">
              <MarkdownContent content={test.description} compact />
            </div>
          )}
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1">
              <ListChecks className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Вопросов: {questions.length}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {test.timeLimitMinutes > 0
                ? `Лимит: ${test.timeLimitMinutes} мин`
                : "Без ограничения времени"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1">
              <Target className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Макс. баллов: {maxScore}
              {test.passingScore !== undefined ? ` · Проходной: ${test.passingScore}` : ""}
            </span>
            {test.ktNumber ? (
              <Badge tone="info">КТ {test.ktNumber}</Badge>
            ) : test.type === "CONTROL_POINT" ? (
              <Badge tone="info">Контрольная точка</Badge>
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <Loader label="Загружаем вопросы для предпросмотра..." />
        ) : loadError ? (
          <div className="rounded-sm border border-red-500/30 bg-red-500/[0.12] px-4 py-3 text-sm text-danger" role="alert">
            {loadError}
          </div>
        ) : questions.length === 0 ? (
          <Card>
            <p className="text-sm text-muted-foreground">
              В этом тесте пока нет вопросов. Добавьте вопросы в конструкторе, чтобы проверить их отображение.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="Навигатор по вопросам">
                {questions.map((q, idx) => {
                  const answered = isQuestionAnswered(q);
                  const active = viewMode === "step" && idx === safeActiveIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-label={`Вопрос ${idx + 1}${answered ? " (отвечено)" : ""}`}
                      aria-current={active ? "step" : undefined}
                      onClick={() => {
                        setViewMode("step");
                        setActiveIndex(idx);
                      }}
                      className={cn(
                        "inline-flex h-9 w-9 items-center justify-center rounded-sm border text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : answered
                            ? "border-success/50 bg-success/10 text-success hover:bg-success/20"
                            : "border-border bg-surface text-foreground hover:bg-surface-hover",
                      )}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  Отвечено: {answeredCount} / {questions.length}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setViewMode((mode) => (mode === "step" ? "all" : "step"))}
                >
                  {viewMode === "step" ? "Показать все" : "По одному"}
                </Button>
                {answeredCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetLocalAnswers}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Сбросить</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="max-h-[55dvh] space-y-4 overflow-y-auto pr-1">
              {visibleQuestions.map(({ question: q, index }) => {
                const answered = isQuestionAnswered(q);
                const orderedIds =
                  q.type === "SEQUENCE" ? getSequenceOrder(q, answers[q.id]) : [];

                return (
                  <Card key={q.id}>
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="min-w-0 flex-1 break-words text-base font-semibold leading-snug text-foreground">
                          <span className="mr-1.5 tabular-nums text-primary">{index + 1}.</span>
                          {q.text}
                        </h3>
                        <div className="flex shrink-0 items-center gap-2">
                          {answered && <Badge tone="success">Выбран ответ</Badge>}
                          <Badge tone="neutral" className="tabular-nums">
                            {q.points} баллов
                          </Badge>
                        </div>
                      </div>

                      {q.description && q.description.trim().length > 0 && (
                        <div className="rounded-sm border border-border bg-muted/40 px-3.5 py-2.5 text-sm">
                          <MarkdownContent content={q.description} compact />
                        </div>
                      )}

                      {q.type === "RADIO" && (
                        <div className="grid gap-2.5">
                          {q.options.map((opt) => {
                            const isChecked = (answers[q.id] ?? [])[0] === opt.id;
                            return (
                              <label
                                key={opt.id}
                                className={cn(
                                  "flex min-h-[44px] cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-2.5 text-sm transition-colors select-none",
                                  isChecked
                                    ? "border-primary bg-muted font-medium text-foreground"
                                    : "border-border bg-bg text-foreground hover:bg-surface-hover",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`preview-question-${q.id}`}
                                  value={opt.id}
                                  checked={isChecked}
                                  onChange={() => handleRadioChange(q.id, opt.id)}
                                  className="h-4 w-4 shrink-0 accent-primary"
                                />
                                <span className="min-w-0 flex-1 break-words leading-snug">
                                  {opt.text}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {q.type === "CHECKBOX" && (
                        <div className="grid gap-2.5">
                          {q.options.map((opt) => {
                            const isChecked = (answers[q.id] ?? []).includes(opt.id);
                            return (
                              <label
                                key={opt.id}
                                className={cn(
                                  "flex min-h-[44px] cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-2.5 text-sm transition-colors select-none",
                                  isChecked
                                    ? "border-primary bg-muted font-medium text-foreground"
                                    : "border-border bg-bg text-foreground hover:bg-surface-hover",
                                )}
                              >
                                <input
                                  type="checkbox"
                                  value={opt.id}
                                  checked={isChecked}
                                  onChange={() => handleCheckboxChange(q.id, opt.id)}
                                  className="h-4 w-4 shrink-0 accent-primary"
                                />
                                <span className="min-w-0 flex-1 break-words leading-snug">
                                  {opt.text}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {q.type === "SEQUENCE" && (
                        <div className="space-y-3">
                          <p className="text-xs text-muted-foreground">
                            Установите нужный порядок с помощью кнопок ↑ / ↓ или введите номера через запятую.
                          </p>
                          <div className="grid gap-2">
                            {orderedIds.map((optId, itemIndex) => {
                              const optIndex = q.options.findIndex((o) => o.id === optId);
                              const opt = optIndex !== -1 ? q.options[optIndex] : undefined;
                              if (!opt) return null;
                              return (
                                <div
                                  key={opt.id}
                                  className={cn(
                                    "flex min-h-[44px] items-center justify-between gap-2.5 rounded-sm border px-3 py-2",
                                    answered ? "border-primary bg-muted" : "border-border bg-bg",
                                  )}
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-xs font-bold text-foreground tabular-nums">
                                      {itemIndex + 1}
                                    </span>
                                    <span className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                                      {opt.text}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={itemIndex === 0}
                                      aria-label={`Переместить «${opt.text}» выше`}
                                      onClick={() => handleSequenceMove(q, itemIndex, itemIndex - 1)}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface text-foreground hover:border-primary hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-40"
                                    >
                                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={itemIndex === orderedIds.length - 1}
                                      aria-label={`Переместить «${opt.text}» ниже`}
                                      onClick={() => handleSequenceMove(q, itemIndex, itemIndex + 1)}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border bg-surface text-foreground hover:border-primary hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-40"
                                    >
                                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <Input
                            label="Или введите порядок номерами (например: 1, 3, 2, 4)"
                            placeholder="Например: 1, 3, 2, 4"
                            value={sequenceInputs[q.id] ?? ""}
                            onChange={(e) => handleSequenceInputChange(q, e.target.value)}
                          />
                        </div>
                      )}

                      {q.type === "TEXT" && (
                        <div className="space-y-1.5">
                          <label className="ui-field w-full">
                            <span className="ui-field__label">Ваш ответ</span>
                            <textarea
                              className="ui-input min-h-[100px] resize-y"
                              rows={4}
                              maxLength={MAX_TEXT_ANSWER_LENGTH}
                              placeholder="Введите развёрнутый ответ..."
                              value={answers[q.id]?.[0] ?? ""}
                              onChange={(e) =>
                                setAnswers((prev) => ({ ...prev, [q.id]: [e.target.value] }))
                              }
                            />
                          </label>
                          <div className="flex justify-end text-xs text-muted-foreground tabular-nums">
                            {(answers[q.id]?.[0] ?? "").length} / {MAX_TEXT_ANSWER_LENGTH}
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>

            {viewMode === "step" && questions.length > 1 && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safeActiveIndex === 0}
                  onClick={() => setActiveIndex((idx) => Math.max(0, idx - 1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Предыдущий</span>
                </Button>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {safeActiveIndex + 1} / {questions.length}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safeActiveIndex >= questions.length - 1}
                  onClick={() => setActiveIndex((idx) => Math.min(questions.length - 1, idx + 1))}
                >
                  <span>Следующий</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Закрыть предпросмотр
          </Button>
        </div>
      </div>
    </Modal>
  );
};
