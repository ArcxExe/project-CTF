import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Pencil, Trash2 } from "lucide-react";
import type { QuizQuestion } from "@/shared/api/services/tests";
import { cn } from "@/shared/lib/cn";
import { stripMarkdown } from "@/shared/lib/markdown";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface TestConstructorModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  questions: QuizQuestion[];
  selectedQuestionId: string | null;
  isQuestionsLoading: boolean;
  onSelectQuestion: (question: QuizQuestion) => void;
  onStartEditQuestion: (question: QuizQuestion) => void;
  onDeleteQuestion: (questionId: string) => void;
  onCloneQuestion?: (question: QuizQuestion) => void;
  onPreviewTest?: () => void;
  onMoveQuestion?: (questionId: string, direction: "up" | "down") => void;
  isReordering?: boolean;
  isCloningQuestion?: boolean;
  questionPanelFooter: ReactNode;
  optionsPanel: ReactNode;
}

export const TestConstructorModal = ({
  open,
  title,
  onClose,
  questions,
  selectedQuestionId,
  isQuestionsLoading,
  onSelectQuestion,
  onStartEditQuestion,
  onDeleteQuestion,
  onCloneQuestion,
  onPreviewTest,
  onMoveQuestion,
  isReordering = false,
  isCloningQuestion = false,
  questionPanelFooter,
  optionsPanel,
}: TestConstructorModalProps) => {
  const [activeTab, setActiveTab] = useState<"questions" | "options">("questions");

  useEffect(() => {
    if (open) {
      setActiveTab("questions");
    }
  }, [open]);

  const totalPoints = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

  const handleSelectQuestion = (question: QuizQuestion) => {
    onSelectQuestion(question);
    setActiveTab("options");
  };

  return (
    <Modal open={open} title={title} onClose={onClose} size="xl">
      <div
        role="tablist"
        aria-label="Разделы конструктора вопросов"
        className="mb-4 grid grid-cols-2 gap-1.5 rounded-sm border border-border bg-muted p-1 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "questions"}
          onClick={() => setActiveTab("questions")}
          className={cn(
            "min-h-[40px] rounded-sm px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            activeTab === "questions"
              ? "bg-surface text-foreground shadow-soft"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Вопросы
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "options"}
          onClick={() => setActiveTab("options")}
          className={cn(
            "min-h-[40px] rounded-sm px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            activeTab === "options"
              ? "bg-surface text-foreground shadow-soft"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Варианты ответа
        </button>
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:max-h-[75dvh] lg:grid-cols-[1.2fr_1fr] lg:grid-rows-[minmax(0,1fr)] lg:gap-6 lg:overflow-hidden">
        <div
          className={cn(
            "min-h-0 min-w-0 flex-col gap-3 lg:max-h-[75dvh] lg:overflow-y-auto lg:border-r lg:border-border lg:pr-6",
            activeTab === "questions" ? "flex" : "hidden lg:flex",
          )}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-foreground sm:text-base">
              Вопросы ({questions.length}) · Макс. баллов:{" "}
              <span className="tabular-nums">{totalPoints}</span>
            </h4>
            {onPreviewTest && (
              <Button type="button" size="sm" variant="secondary" onClick={onPreviewTest}>
                <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Предпросмотр</span>
              </Button>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-2 lg:min-h-[120px] lg:overflow-y-auto lg:pr-1">
            {isQuestionsLoading ? (
              <Loader label="Загрузка вопросов..." />
            ) : questions.length > 0 ? (
              questions.map((q, index) => {
                const isSelected = q.id === selectedQuestionId;
                return (
                  <div
                    key={q.id}
                    className={cn(
                      "flex items-start gap-2 rounded-sm border transition-colors",
                      isSelected
                        ? "border-2 border-primary bg-muted"
                        : "border-border bg-surface hover:bg-surface-hover",
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectQuestion(q)}
                      className="min-h-[44px] min-w-0 flex-1 rounded-sm px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="text-xs font-bold uppercase tracking-wider text-primary tabular-nums">
                        {q.type === "TEXT" ? "TEXT · Свободный ответ" : q.type} · {q.points} баллов · Порядок: {q.ordering}
                      </div>
                      <div className="mt-1 break-words text-sm font-medium text-foreground">
                        {q.text}
                      </div>
                      {q.description && q.description.trim().length > 0 && (
                        <div className="mt-0.5 line-clamp-1 break-words text-xs text-muted-foreground">
                          {stripMarkdown(q.description)}
                        </div>
                      )}
                    </button>
                    <div className="flex shrink-0 items-center gap-1 pr-2 pt-2">
                      {onMoveQuestion && (
                        <>
                          <button
                            type="button"
                            aria-label="Переместить вопрос выше"
                            title="Выше"
                            disabled={isReordering || index === 0}
                            onClick={() => onMoveQuestion(q.id, "up")}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Переместить вопрос ниже"
                            title="Ниже"
                            disabled={isReordering || index === questions.length - 1}
                            onClick={() => onMoveQuestion(q.id, "down")}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                      {onCloneQuestion && (
                        <button
                          type="button"
                          aria-label="Дублировать вопрос"
                          title="Дублировать"
                          disabled={isCloningQuestion}
                          onClick={() => onCloneQuestion(q)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Редактировать вопрос"
                        title="Редактировать вопрос"
                        onClick={() => onStartEditQuestion(q)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Удалить вопрос"
                        title="Удалить вопрос"
                        onClick={() => onDeleteQuestion(q.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-4 text-sm text-muted-foreground">
                Вопросов пока нет. Добавьте первый вопрос ниже.
              </div>
            )}
          </div>

          <div className="shrink-0">{questionPanelFooter}</div>
        </div>

        <div
          className={cn(
            "min-h-0 min-w-0 flex-col lg:max-h-[75dvh]",
            activeTab === "options" ? "flex" : "hidden lg:flex",
          )}
        >
          {optionsPanel}
        </div>
      </div>
    </Modal>
  );
};
