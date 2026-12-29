import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDown, ArrowUp, Copy, Eye, Image as ImageIcon, Plus, UserCheck, X } from "lucide-react";
import type { QuizOption, QuizQuestion } from "@/shared/api/services/tests";
import { cn } from "@/shared/lib/cn";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import "./TestConstructorModal.css";

const TYPE_SHORT_LABELS: Record<QuizQuestion["type"], string> = {
  RADIO: "Radio",
  CHECKBOX: "Checkbox",
  SEQUENCE: "Порядок",
  TEXT: "Произвольный",
};

const TYPE_CARDS: Array<{ value: QuizQuestion["type"]; icon: string; label: string }> = [
  { value: "RADIO", icon: "◉", label: "Один выбор" },
  { value: "CHECKBOX", icon: "☑", label: "Множ. выбор" },
  { value: "SEQUENCE", icon: "⇅", label: "Последовательность" },
  { value: "TEXT", icon: "✎", label: "Произвольный" },
];

const QUICK_POINTS = [5, 10, 20, 30];
const SAVE_DEBOUNCE_MS = 500;

interface DraftOption {
  localId: string;
  questionId: string;
  text: string;
  isCorrect: boolean;
  sequenceOrder: number;
}

interface QuestionDraft {
  text?: string;
  description?: string;
  points?: string;
}

export interface TestConstructorModalProps {
  open: boolean;
  testTitle: string;
  onClose: () => void;
  questions: QuizQuestion[];
  selectedQuestionId: string | null;
  isQuestionsLoading: boolean;
  onSelectQuestion: (question: QuizQuestion) => void;
  onCreateQuestion: () => Promise<QuizQuestion | null> | void;
  onUpdateQuestion: (
    questionId: string,
    patch: {
      text?: string;
      description?: string;
      type?: QuizQuestion["type"];
      points?: number;
    },
  ) => Promise<boolean | void> | void;
  onDeleteQuestion: (questionId: string) => void;
  onCloneQuestion?: (question: QuizQuestion) => Promise<void> | void;
  onMoveQuestion?: (questionId: string, direction: "up" | "down") => Promise<void> | void;
  onAddOption: (
    questionId: string,
    payload: { text: string; isCorrect: boolean; sequenceOrder?: number },
  ) => Promise<QuizOption | null>;
  onUpdateOption: (
    questionId: string,
    optionId: string,
    patch: { text?: string; isCorrect?: boolean; sequenceOrder?: number },
  ) => Promise<QuizOption | null>;
  onDeleteOption: (questionId: string, optionId: string) => Promise<boolean | void>;
  onMoveOption?: (
    questionId: string,
    optionId: string,
    direction: "up" | "down",
  ) => Promise<void>;
  isCreatingQuestion?: boolean;
  isReordering?: boolean;
  isCloningQuestion?: boolean;
}

const sortOptionsCanonically = (options: QuizOption[]): QuizOption[] =>
  [...options].sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0));

const getQuestionValidationWarning = (
  question: Pick<QuizQuestion, "type">,
  effectiveText: string,
  effectiveOptions: Array<{ isCorrect?: boolean }>,
): string | null => {
  if (!effectiveText.trim()) return "Пустой вопрос";
  if (
    (question.type === "RADIO" || question.type === "CHECKBOX") &&
    !effectiveOptions.some((o) => Boolean(o.isCorrect))
  ) {
    return "Нет правильного";
  }
  if (question.type === "SEQUENCE" && effectiveOptions.length < 2) {
    return "Мин. 2 шага";
  }
  return null;
};

let draftIdCounter = 1;
const nextDraftId = () => `draft-opt-${Date.now()}-${draftIdCounter++}`;

export const TestConstructorModal = ({
  open,
  testTitle,
  onClose,
  questions,
  selectedQuestionId,
  isQuestionsLoading,
  onSelectQuestion,
  onCreateQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onCloneQuestion,
  onMoveQuestion,
  onAddOption,
  onUpdateOption,
  onDeleteOption,
  onMoveOption,
  isCreatingQuestion = false,
  isReordering = false,
  isCloningQuestion = false,
}: TestConstructorModalProps) => {
  const [mobilePane, setMobilePane] = useState<"questions" | "editor">("questions");
  const [mdMode, setMdMode] = useState<"edit" | "preview">("edit");
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  const [questionDrafts, setQuestionDrafts] = useState<Record<string, QuestionDraft>>({});
  const [optionTextDrafts, setOptionTextDrafts] = useState<Record<string, string>>({});
  const [draftOptions, setDraftOptions] = useState<DraftOption[]>([]);
  const [previewSeqOrders, setPreviewSeqOrders] = useState<Record<string, string[]>>({});

  const questionDraftsRef = useRef(questionDrafts);
  const optionTextDraftsRef = useRef(optionTextDrafts);
  const draftOptionsRef = useRef(draftOptions);
  const questionsRef = useRef(questions);

  questionDraftsRef.current = questionDrafts;
  optionTextDraftsRef.current = optionTextDrafts;
  draftOptionsRef.current = draftOptions;
  questionsRef.current = questions;

  const questionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const optionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const draftOptionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const creatingDraftIdsRef = useRef<Set<string>>(new Set());
  const serverIdToRenderKeyRef = useRef<Map<string, string>>(new Map());

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const mdTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingFocusQuestionIdRef = useRef<string | null>(null);
  const pendingFocusOptionKeyRef = useRef<string | null>(null);

  const clearAllTimers = useCallback(() => {
    questionTimersRef.current.forEach((timer) => clearTimeout(timer));
    questionTimersRef.current.clear();
    optionTimersRef.current.forEach((timer) => clearTimeout(timer));
    optionTimersRef.current.clear();
    draftOptionTimersRef.current.forEach((timer) => clearTimeout(timer));
    draftOptionTimersRef.current.clear();
  }, []);

  useEffect(() => {
    if (!open) {
      clearAllTimers();
      setIsPreviewMode(false);
      setMdMode("edit");
      setMobilePane("questions");
      setQuestionDrafts({});
      setOptionTextDrafts({});
      setDraftOptions([]);
      setPreviewSeqOrders({});
      creatingDraftIdsRef.current.clear();
      serverIdToRenderKeyRef.current.clear();
      pendingFocusQuestionIdRef.current = null;
      pendingFocusOptionKeyRef.current = null;
    }
  }, [open, clearAllTimers]);

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  useEffect(() => {
    if (
      open &&
      !isPreviewMode &&
      pendingFocusQuestionIdRef.current &&
      selectedQuestionId === pendingFocusQuestionIdRef.current
    ) {
      pendingFocusQuestionIdRef.current = null;
      requestAnimationFrame(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      });
    }
  }, [open, isPreviewMode, selectedQuestionId]);

  useEffect(() => {
    if (pendingFocusOptionKeyRef.current) {
      const targetKey = pendingFocusOptionKeyRef.current;
      const el = document.querySelector<HTMLInputElement>(`[data-qc-opt-key="${targetKey}"]`);
      if (el) {
        pendingFocusOptionKeyRef.current = null;
        el.focus();
      }
    }
  });

  const getEffectiveQuestion = useCallback(
    (q: QuizQuestion) => {
      const draft = questionDrafts[q.id];
      const text = draft?.text !== undefined ? draft.text : q.text;
      const description = draft?.description !== undefined ? draft.description : (q.description ?? "");
      const pointsStr = draft?.points !== undefined ? draft.points : String(q.points ?? 0);
      const parsedPoints = pointsStr.trim() === "" ? 0 : Math.max(0, Number(pointsStr) || 0);
      const savedOpts = q.options.map((o) => ({
        ...o,
        text: optionTextDrafts[o.id] !== undefined ? optionTextDrafts[o.id] : o.text,
      }));
      const qDraftOpts = draftOptions.filter((d) => d.questionId === q.id);
      return {
        ...q,
        text,
        description,
        pointsStr,
        points: parsedPoints,
        savedOptions: savedOpts,
        draftOptions: qDraftOpts,
        allOptionsForValidation: [...savedOpts, ...qDraftOpts],
      };
    },
    [questionDrafts, optionTextDrafts, draftOptions],
  );

  const flushQuestionDraft = useCallback(
    async (questionId: string) => {
      const timer = questionTimersRef.current.get(questionId);
      if (timer) {
        clearTimeout(timer);
        questionTimersRef.current.delete(questionId);
      }
      const draft = questionDraftsRef.current[questionId];
      if (!draft) return;

      const base = questionsRef.current.find((q) => q.id === questionId);
      if (!base) return;

      const patch: { text?: string; description?: string; points?: number } = {};
      if (draft.text !== undefined) {
        const trimmed = draft.text.trim();
        if (trimmed.length > 0 && trimmed !== base.text) {
          patch.text = trimmed;
        }
      }
      if (draft.description !== undefined && draft.description !== (base.description ?? "")) {
        patch.description = draft.description;
      }
      if (draft.points !== undefined) {
        const parsed = Math.max(0, Number(draft.points) || 0);
        if (Number.isFinite(parsed) && parsed !== base.points) {
          patch.points = parsed;
        }
      }

      if (Object.keys(patch).length > 0) {
        const ok = await onUpdateQuestion(questionId, patch);
        if (ok === false) return;
      }

      setQuestionDrafts((prev) => {
        const cur = prev[questionId];
        if (!cur) return prev;
        const nextDraft: QuestionDraft = { ...cur };
        if (patch.text !== undefined && cur.text?.trim() === patch.text) {
          delete nextDraft.text;
        }
        if (patch.description !== undefined && cur.description === patch.description) {
          delete nextDraft.description;
        }
        if (patch.points !== undefined && (Math.max(0, Number(cur.points) || 0) === patch.points)) {
          delete nextDraft.points;
        }
        if (Object.keys(nextDraft).length === 0) {
          const rest = { ...prev };
          delete rest[questionId];
          return rest;
        }
        return { ...prev, [questionId]: nextDraft };
      });
    },
    [onUpdateQuestion],
  );

  const scheduleQuestionSave = useCallback(
    (questionId: string) => {
      const existing = questionTimersRef.current.get(questionId);
      if (existing) clearTimeout(existing);
      questionTimersRef.current.set(
        questionId,
        setTimeout(() => {
          questionTimersRef.current.delete(questionId);
          void flushQuestionDraft(questionId);
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [flushQuestionDraft],
  );

  const flushOptionTextDraft = useCallback(
    async (questionId: string, optionId: string, revertIfBlank = false) => {
      const timer = optionTimersRef.current.get(optionId);
      if (timer) {
        clearTimeout(timer);
        optionTimersRef.current.delete(optionId);
      }
      const draftText = optionTextDraftsRef.current[optionId];
      if (draftText === undefined) return;

      const question = questionsRef.current.find((q) => q.id === questionId);
      const baseOpt = question?.options.find((o) => o.id === optionId);
      if (!baseOpt) return;

      const trimmed = draftText.trim();
      if (!trimmed) {
        if (revertIfBlank) {
          setOptionTextDrafts((prev) => {
            const next = { ...prev };
            delete next[optionId];
            return next;
          });
        }
        return;
      }

      if (trimmed === baseOpt.text) {
        setOptionTextDrafts((prev) => {
          const next = { ...prev };
          delete next[optionId];
          return next;
        });
        return;
      }

      const updated = await onUpdateOption(questionId, optionId, { text: trimmed });
      if (updated) {
        setOptionTextDrafts((prev) => {
          if (prev[optionId]?.trim() === trimmed) {
            const next = { ...prev };
            delete next[optionId];
            return next;
          }
          return prev;
        });
      }
    },
    [onUpdateOption],
  );

  const scheduleOptionSave = useCallback(
    (questionId: string, optionId: string) => {
      const existing = optionTimersRef.current.get(optionId);
      if (existing) clearTimeout(existing);
      optionTimersRef.current.set(
        optionId,
        setTimeout(() => {
          optionTimersRef.current.delete(optionId);
          void flushOptionTextDraft(questionId, optionId, false);
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [flushOptionTextDraft],
  );

  const flushDraftOption = useCallback(
    async (localId: string) => {
      const timer = draftOptionTimersRef.current.get(localId);
      if (timer) {
        clearTimeout(timer);
        draftOptionTimersRef.current.delete(localId);
      }
      if (creatingDraftIdsRef.current.has(localId)) return;

      const draft = draftOptionsRef.current.find((d) => d.localId === localId);
      if (!draft) return;

      const trimmed = draft.text.trim();
      if (!trimmed) return;

      creatingDraftIdsRef.current.add(localId);
      try {
        const created = await onAddOption(draft.questionId, {
          text: trimmed,
          isCorrect: draft.isCorrect,
          sequenceOrder: draft.sequenceOrder,
        });
        if (!created) return;

        serverIdToRenderKeyRef.current.set(created.id, localId);
        const latestDraft = draftOptionsRef.current.find((d) => d.localId === localId);
        const latestText = latestDraft?.text ?? trimmed;

        setDraftOptions((prev) => prev.filter((d) => d.localId !== localId));

        if (latestText.trim() && latestText.trim() !== created.text) {
          setOptionTextDrafts((prev) => ({ ...prev, [created.id]: latestText }));
          scheduleOptionSave(draft.questionId, created.id);
        }
      } finally {
        creatingDraftIdsRef.current.delete(localId);
      }
    },
    [onAddOption, scheduleOptionSave],
  );

  const scheduleDraftOptionSave = useCallback(
    (localId: string) => {
      const existing = draftOptionTimersRef.current.get(localId);
      if (existing) clearTimeout(existing);
      draftOptionTimersRef.current.set(
        localId,
        setTimeout(() => {
          draftOptionTimersRef.current.delete(localId);
          void flushDraftOption(localId);
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [flushDraftOption],
  );

  const flushAllForQuestion = useCallback(
    async (questionId: string | null) => {
      if (!questionId) return;
      const tasks: Promise<unknown>[] = [flushQuestionDraft(questionId)];
      const q = questionsRef.current.find((item) => item.id === questionId);
      if (q) {
        for (const opt of q.options) {
          if (optionTextDraftsRef.current[opt.id] !== undefined) {
            tasks.push(flushOptionTextDraft(questionId, opt.id, true));
          }
        }
      }
      for (const d of draftOptionsRef.current) {
        if (d.questionId === questionId && d.text.trim()) {
          tasks.push(flushDraftOption(d.localId));
        }
      }
      await Promise.all(tasks);
    },
    [flushQuestionDraft, flushOptionTextDraft, flushDraftOption],
  );

  const handleClose = () => {
    void flushAllForQuestion(selectedQuestionId);
    onClose();
  };

  const handleSelectQuestion = (question: QuizQuestion) => {
    if (selectedQuestionId && selectedQuestionId !== question.id) {
      void flushAllForQuestion(selectedQuestionId);
    }
    onSelectQuestion(question);
    setMdMode("edit");
    setMobilePane("editor");
  };

  const handleCreateQuestionClick = async () => {
    if (isCreatingQuestion) return;
    await flushAllForQuestion(selectedQuestionId);
    const created = await onCreateQuestion();
    setIsPreviewMode(false);
    setMdMode("edit");
    setMobilePane("editor");
    if (created?.id) {
      pendingFocusQuestionIdRef.current = created.id;
    }
  };

  const handleTogglePreview = async () => {
    if (!isPreviewMode) {
      await flushAllForQuestion(selectedQuestionId);
    }
    setIsPreviewMode((prev) => !prev);
  };

  const handleTypeChange = async (question: QuizQuestion, nextType: QuizQuestion["type"]) => {
    if (question.type === nextType) return;
    await flushQuestionDraft(question.id);
    await onUpdateQuestion(question.id, { type: nextType });
  };

  const handlePointsQuickSet = async (questionId: string, points: number) => {
    const existingTimer = questionTimersRef.current.get(questionId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      questionTimersRef.current.delete(questionId);
    }
    setQuestionDrafts((prev) => ({
      ...prev,
      [questionId]: { ...prev[questionId], points: String(points) },
    }));
    await onUpdateQuestion(questionId, { points });
  };

  const handleMarkdownTool = (tool: "bold" | "italic" | "code" | "image", question: QuizQuestion) => {
    const current =
      questionDraftsRef.current[question.id]?.description !== undefined
        ? questionDraftsRef.current[question.id].description!
        : (question.description ?? "");

    const applyValue = (nextValue: string, cursorStart?: number, cursorEnd?: number) => {
      setQuestionDrafts((prev) => ({
        ...prev,
        [question.id]: { ...prev[question.id], description: nextValue },
      }));
      scheduleQuestionSave(question.id);
      if (mdMode !== "edit") {
        setMdMode("edit");
      }
      requestAnimationFrame(() => {
        const ta = mdTextareaRef.current;
        if (!ta) return;
        ta.focus();
        if (cursorStart !== undefined && cursorEnd !== undefined) {
          ta.setSelectionRange(cursorStart, cursorEnd);
        }
      });
    };

    const ta = mdMode === "edit" ? mdTextareaRef.current : null;
    if (ta) {
      const start = ta.selectionStart ?? current.length;
      const end = ta.selectionEnd ?? current.length;
      const selected = current.slice(start, end);
      let replacement = "";
      let nextStart = start;
      let nextEnd = end;

      if (tool === "bold") {
        const inner = selected || "жирный текст";
        replacement = `**${inner}**`;
        nextStart = start + 2;
        nextEnd = nextStart + inner.length;
      } else if (tool === "italic") {
        const inner = selected || "курсив";
        replacement = `*${inner}*`;
        nextStart = start + 1;
        nextEnd = nextStart + inner.length;
      } else if (tool === "code") {
        const inner = selected || 'print("Hello")';
        replacement = `\n\`\`\`python\n${inner}\n\`\`\`\n`;
        nextStart = start + 11;
        nextEnd = nextStart + inner.length;
      } else {
        replacement = `\n![описание](https://...)\n`;
        nextStart = start + replacement.length;
        nextEnd = nextStart;
      }
      const nextValue = current.slice(0, start) + replacement + current.slice(end);
      applyValue(nextValue, nextStart, nextEnd);
      return;
    }

    const snippet =
      tool === "bold"
        ? "**жирный текст**"
        : tool === "italic"
          ? "*курсив*"
          : tool === "code"
            ? '\n```python\nprint("Hello")\n```\n'
            : "\n![описание](https://...)\n";
    applyValue(current + snippet);
  };

  const handleAddDraftOption = (question: QuizQuestion) => {
    const existingOrders = [
      ...question.options.map((o) => o.sequenceOrder ?? 0),
      ...draftOptionsRef.current
        .filter((d) => d.questionId === question.id)
        .map((d) => d.sequenceOrder),
    ];
    const nextOrder = Math.max(
      question.options.length +
        draftOptionsRef.current.filter((d) => d.questionId === question.id).length +
        1,
      ...existingOrders.map((n) => n + 1),
    );
    const localId = nextDraftId();
    pendingFocusOptionKeyRef.current = localId;
    setDraftOptions((prev) => [
      ...prev,
      {
        localId,
        questionId: question.id,
        text: "",
        isCorrect: false,
        sequenceOrder: nextOrder,
      },
    ]);
  };

  const handleToggleSavedOptionCorrect = async (question: QuizQuestion, opt: QuizOption) => {
    if (question.type === "RADIO") {
      if (opt.isCorrect) return;
      await onUpdateOption(question.id, opt.id, { isCorrect: true });
    } else {
      await onUpdateOption(question.id, opt.id, { isCorrect: !opt.isCorrect });
    }
  };

  const handleToggleDraftOptionCorrect = (question: QuizQuestion, draft: DraftOption) => {
    setDraftOptions((prev) =>
      prev.map((d) => {
        if (d.localId === draft.localId) {
          return { ...d, isCorrect: question.type === "RADIO" ? true : !d.isCorrect };
        }
        if (question.type === "RADIO" && d.questionId === question.id) {
          return { ...d, isCorrect: false };
        }
        return d;
      }),
    );
  };

  const handleDeleteSavedOption = async (questionId: string, optionId: string) => {
    const timer = optionTimersRef.current.get(optionId);
    if (timer) {
      clearTimeout(timer);
      optionTimersRef.current.delete(optionId);
    }
    const ok = await onDeleteOption(questionId, optionId);
    if (ok !== false) {
      setOptionTextDrafts((prev) => {
        const next = { ...prev };
        delete next[optionId];
        return next;
      });
    }
  };

  const handleDeleteDraftOption = (localId: string) => {
    const timer = draftOptionTimersRef.current.get(localId);
    if (timer) {
      clearTimeout(timer);
      draftOptionTimersRef.current.delete(localId);
    }
    setDraftOptions((prev) => prev.filter((d) => d.localId !== localId));
  };

  const effectiveQuestions = useMemo(
    () => questions.map((q) => getEffectiveQuestion(q)),
    [questions, getEffectiveQuestion],
  );

  const totalPoints = useMemo(
    () => effectiveQuestions.reduce((sum, q) => sum + (Number(q.points) || 0), 0),
    [effectiveQuestions],
  );

  const activeEffectiveQuestion = useMemo(
    () => effectiveQuestions.find((q) => q.id === selectedQuestionId) ?? null,
    [effectiveQuestions, selectedQuestionId],
  );

  const activeRawQuestion = useMemo(
    () => questions.find((q) => q.id === selectedQuestionId) ?? null,
    [questions, selectedQuestionId],
  );

  const handlePreviewSequenceMove = (
    questionId: string,
    orderedIds: string[],
    fromIdx: number,
    toIdx: number,
  ) => {
    if (toIdx < 0 || toIdx >= orderedIds.length) return;
    const next = [...orderedIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setPreviewSeqOrders((prev) => ({ ...prev, [questionId]: next }));
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          handleClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="qc-overlay" />
        <Dialog.Content aria-describedby={undefined} className="qc-modal">
          <header className="qc-header">
            <div className="qc-mh-left">
              <Dialog.Title className="qc-mh-title">Конструктор вопросов</Dialog.Title>
              {testTitle && (
                <span className="qc-test-chip" title={testTitle}>
                  {testTitle}
                </span>
              )}
              <span className="qc-summary-pill">
                {questions.length} вопр. · Макс. баллов: {totalPoints}
              </span>
            </div>

            <div className="qc-mh-right">
              <button
                type="button"
                className={cn("qc-btn-ghost", isPreviewMode && "active")}
                aria-pressed={isPreviewMode}
                onClick={() => void handleTogglePreview()}
              >
                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Предпросмотр</span>
              </button>
              <button
                type="button"
                className="qc-close-btn"
                aria-label="Закрыть"
                title="Закрыть"
                onClick={handleClose}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {!isPreviewMode ? (
            <>
              <div
                className="qc-mobile-tabs"
                role="tablist"
                aria-label="Разделы конструктора вопросов"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobilePane === "questions"}
                  className={cn("qc-mobile-tab", mobilePane === "questions" && "active")}
                  onClick={() => setMobilePane("questions")}
                >
                  Вопросы ({questions.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobilePane === "editor"}
                  className={cn("qc-mobile-tab", mobilePane === "editor" && "active")}
                  onClick={() => setMobilePane("editor")}
                >
                  Редактор
                </button>
              </div>

              <div className="qc-modal-body">
                <aside
                  className={cn(
                    "qc-sidebar",
                    mobilePane !== "questions" && "qc-mobile-hidden",
                  )}
                >
                  <div className="qc-sidebar-head">
                    <span>Вопросы</span>
                    <span>{questions.length} шт.</span>
                  </div>

                  <div className="qc-q-list">
                    {isQuestionsLoading ? (
                      <Loader label="Загрузка вопросов..." />
                    ) : effectiveQuestions.length > 0 ? (
                      effectiveQuestions.map((eq, index) => {
                        const rawQ = questions[index];
                        const isActive = eq.id === selectedQuestionId;
                        const warn = getQuestionValidationWarning(
                          eq,
                          eq.text,
                          eq.allOptionsForValidation,
                        );
                        return (
                          <div
                            key={eq.id}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isActive}
                            className={cn("qc-q-item", isActive && "active")}
                            onClick={() => handleSelectQuestion(rawQ)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                handleSelectQuestion(rawQ);
                              }
                            }}
                          >
                            <div className="qc-q-item-top">
                              <div className="qc-q-meta">
                                <span className="qc-q-num">{index + 1}</span>
                                <span>{TYPE_SHORT_LABELS[eq.type]}</span>
                                <span>· {eq.points} б.</span>
                              </div>
                              <div className="qc-q-actions">
                                {onMoveQuestion && (
                                  <>
                                    <button
                                      type="button"
                                      className="qc-mini-icon"
                                      aria-label="Переместить вопрос выше"
                                      title="Вверх"
                                      disabled={isReordering || index === 0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void onMoveQuestion(eq.id, "up");
                                      }}
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      className="qc-mini-icon"
                                      aria-label="Переместить вопрос ниже"
                                      title="Вниз"
                                      disabled={isReordering || index === questions.length - 1}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void onMoveQuestion(eq.id, "down");
                                      }}
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                                {onCloneQuestion && (
                                  <button
                                    type="button"
                                    className="qc-mini-icon"
                                    aria-label="Дублировать вопрос"
                                    title="Дублировать"
                                    disabled={isCloningQuestion}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void onCloneQuestion(rawQ);
                                    }}
                                  >
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="qc-mini-icon del"
                                  aria-label="Удалить вопрос"
                                  title="Удалить"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteQuestion(eq.id);
                                  }}
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                            <div className="qc-q-title">
                              {eq.text.trim() || "Новый вопрос без названия"}
                            </div>
                            <div className="qc-q-foot">
                              <span>
                                {eq.type === "TEXT"
                                  ? "Ручная проверка"
                                  : `${eq.allOptionsForValidation.length} вар.`}
                              </span>
                              {warn ? (
                                <span className="qc-q-warn">⚠ {warn}</span>
                              ) : (
                                <span className="qc-q-ready">Готов ✓</span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="qc-q-empty">
                        Вопросов пока нет. Нажмите «+ Добавить вопрос» ниже.
                      </div>
                    )}
                  </div>

                  <div className="qc-sidebar-foot">
                    <button
                      type="button"
                      className="qc-btn-primary"
                      disabled={isCreatingQuestion}
                      onClick={() => void handleCreateQuestionClick()}
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{isCreatingQuestion ? "Создание..." : "Добавить вопрос"}</span>
                    </button>
                  </div>
                </aside>

                <section
                  className={cn("qc-editor", mobilePane !== "editor" && "qc-mobile-hidden")}
                >
                  {activeEffectiveQuestion && activeRawQuestion ? (
                    <>
                      <div className="qc-top-config">
                        <div>
                          <div className="qc-sec-label">
                            <span>Тип вопроса</span>
                          </div>
                          <div className="qc-type-cards" role="group" aria-label="Тип вопроса">
                            {TYPE_CARDS.map((card) => (
                              <button
                                key={card.value}
                                type="button"
                                aria-pressed={activeEffectiveQuestion.type === card.value}
                                className={cn(
                                  "qc-type-card",
                                  activeEffectiveQuestion.type === card.value && "active",
                                )}
                                onClick={() => void handleTypeChange(activeRawQuestion, card.value)}
                              >
                                <span className="qc-type-ic" aria-hidden="true">
                                  {card.icon}
                                </span>
                                <span>{card.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="qc-sec-label">
                            <span>Баллы</span>
                          </div>
                          <div className="qc-points-box">
                            <div className="qc-points-top">
                              <input
                                type="number"
                                min={0}
                                max={1000}
                                aria-label="Баллы"
                                className="qc-points-input"
                                value={activeEffectiveQuestion.pointsStr}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setQuestionDrafts((prev) => ({
                                    ...prev,
                                    [activeRawQuestion.id]: {
                                      ...prev[activeRawQuestion.id],
                                      points: raw,
                                    },
                                  }));
                                  scheduleQuestionSave(activeRawQuestion.id);
                                }}
                                onBlur={() => void flushQuestionDraft(activeRawQuestion.id)}
                              />
                              <span className="qc-points-unit">баллов</span>
                            </div>
                            <div className="qc-pts-quick">
                              {QUICK_POINTS.map((pts) => (
                                <button
                                  key={pts}
                                  type="button"
                                  className={cn(
                                    "qc-pts-chip",
                                    activeEffectiveQuestion.points === pts && "active",
                                  )}
                                  onClick={() =>
                                    void handlePointsQuickSet(activeRawQuestion.id, pts)
                                  }
                                >
                                  {pts}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="qc-title-input" className="qc-sec-label">
                          <span>Текст вопроса</span>
                        </label>
                        <input
                          ref={titleInputRef}
                          id="qc-title-input"
                          type="text"
                          className="qc-title-input"
                          placeholder="Введите формулировку вопроса..."
                          value={activeEffectiveQuestion.text}
                          onChange={(e) => {
                            const nextText = e.target.value;
                            setQuestionDrafts((prev) => ({
                              ...prev,
                              [activeRawQuestion.id]: {
                                ...prev[activeRawQuestion.id],
                                text: nextText,
                              },
                            }));
                            scheduleQuestionSave(activeRawQuestion.id);
                          }}
                          onBlur={() => void flushQuestionDraft(activeRawQuestion.id)}
                        />
                        {!activeEffectiveQuestion.text.trim() && (
                          <div className="qc-field-error">
                            Введите текст вопроса для сохранения изменений.
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="qc-sec-label">
                          <span>Описание / Код (Markdown)</span>
                        </div>
                        <div className="qc-md-box">
                          <div className="qc-md-bar">
                            <div className="qc-md-tools">
                              <button
                                type="button"
                                className="qc-md-tool"
                                title="Жирный"
                                aria-label="Жирный"
                                onClick={() => handleMarkdownTool("bold", activeRawQuestion)}
                              >
                                B
                              </button>
                              <button
                                type="button"
                                className="qc-md-tool"
                                title="Курсив"
                                aria-label="Курсив"
                                style={{ fontStyle: "italic" }}
                                onClick={() => handleMarkdownTool("italic", activeRawQuestion)}
                              >
                                I
                              </button>
                              <button
                                type="button"
                                className="qc-md-tool"
                                title="Блок кода"
                                aria-label="Код"
                                onClick={() => handleMarkdownTool("code", activeRawQuestion)}
                              >
                                &lt;/&gt; Код
                              </button>
                              <button
                                type="button"
                                className="qc-md-tool"
                                title="Изображение"
                                aria-label="Картинка"
                                onClick={() => handleMarkdownTool("image", activeRawQuestion)}
                              >
                                <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Картинка</span>
                              </button>
                            </div>
                            <div
                              className="qc-seg-mini"
                              role="tablist"
                              aria-label="Режим описания"
                            >
                              <button
                                type="button"
                                role="tab"
                                aria-selected={mdMode === "edit"}
                                className={cn(mdMode === "edit" && "active")}
                                onClick={() => setMdMode("edit")}
                              >
                                Редактор
                              </button>
                              <button
                                type="button"
                                role="tab"
                                aria-selected={mdMode === "preview"}
                                className={cn(mdMode === "preview" && "active")}
                                onClick={() => setMdMode("preview")}
                              >
                                Предпросмотр
                              </button>
                            </div>
                          </div>

                          {mdMode === "edit" ? (
                            <textarea
                              ref={mdTextareaRef}
                              aria-label="Описание / Код (Markdown)"
                              className="qc-md-textarea"
                              placeholder="Уточнения, фрагменты кода, формулы, ссылки или изображения..."
                              value={activeEffectiveQuestion.description}
                              onChange={(e) => {
                                const nextDesc = e.target.value;
                                setQuestionDrafts((prev) => ({
                                  ...prev,
                                  [activeRawQuestion.id]: {
                                    ...prev[activeRawQuestion.id],
                                    description: nextDesc,
                                  },
                                }));
                                scheduleQuestionSave(activeRawQuestion.id);
                              }}
                              onBlur={() => void flushQuestionDraft(activeRawQuestion.id)}
                            />
                          ) : (
                            <div className="qc-md-preview">
                              <MarkdownContent
                                content={activeEffectiveQuestion.description}
                                emptyText="Нет описания"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {activeEffectiveQuestion.type === "TEXT" ? (
                        <div>
                          <div className="qc-sec-label">
                            <span>Формат ответа</span>
                          </div>
                          <div className="qc-manual-review-card">
                            <div className="qc-manual-review-icon" aria-hidden="true">
                              <UserCheck className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="qc-manual-review-title">
                                Ручная проверка преподавателем
                              </div>
                              <div className="qc-manual-review-desc">
                                Студент получит многострочное поле для произвольного ответа,
                                преподаватель проверит и выставит баллы вручную.
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : activeEffectiveQuestion.type === "SEQUENCE" ? (
                        <div>
                          <div className="qc-sec-label">
                            <span>Правильная последовательность шагов</span>
                            <span className="qc-sec-hint">Студенту порядок перемешается</span>
                          </div>
                          <div className="qc-options-list">
                            {sortOptionsCanonically(activeEffectiveQuestion.savedOptions).map(
                              (opt, idx, arr) => {
                                const renderKey =
                                  serverIdToRenderKeyRef.current.get(opt.id) ?? opt.id;
                                return (
                                  <div key={renderKey} className="qc-opt-row">
                                    <span className="qc-step-badge">{idx + 1}</span>
                                    <input
                                      type="text"
                                      data-qc-opt-key={renderKey}
                                      className="qc-opt-input"
                                      aria-label={`Шаг ${idx + 1}`}
                                      placeholder={`Шаг ${idx + 1}...`}
                                      value={opt.text}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setOptionTextDrafts((prev) => ({
                                          ...prev,
                                          [opt.id]: val,
                                        }));
                                        scheduleOptionSave(activeRawQuestion.id, opt.id);
                                      }}
                                      onBlur={() =>
                                        void flushOptionTextDraft(activeRawQuestion.id, opt.id, true)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          void flushOptionTextDraft(
                                            activeRawQuestion.id,
                                            opt.id,
                                            true,
                                          );
                                          handleAddDraftOption(activeRawQuestion);
                                        }
                                      }}
                                    />
                                    {onMoveOption && (
                                      <>
                                        <button
                                          type="button"
                                          className="qc-mini-icon"
                                          aria-label={`Переместить шаг ${idx + 1} выше`}
                                          title="Вверх"
                                          disabled={idx === 0}
                                          onClick={() =>
                                            void onMoveOption(activeRawQuestion.id, opt.id, "up")
                                          }
                                        >
                                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          className="qc-mini-icon"
                                          aria-label={`Переместить шаг ${idx + 1} ниже`}
                                          title="Вниз"
                                          disabled={idx === arr.length - 1}
                                          onClick={() =>
                                            void onMoveOption(activeRawQuestion.id, opt.id, "down")
                                          }
                                        >
                                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      className="qc-mini-icon del"
                                      aria-label="Удалить шаг"
                                      title="Удалить шаг"
                                      onClick={() =>
                                        void handleDeleteSavedOption(activeRawQuestion.id, opt.id)
                                      }
                                    >
                                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                );
                              },
                            )}
                            {activeEffectiveQuestion.draftOptions.map((draft, dIdx) => {
                              const stepNumber =
                                activeEffectiveQuestion.savedOptions.length + dIdx + 1;
                              return (
                                <div key={draft.localId} className="qc-opt-row">
                                  <span className="qc-step-badge">{stepNumber}</span>
                                  <input
                                    type="text"
                                    data-qc-opt-key={draft.localId}
                                    className="qc-opt-input"
                                    aria-label={`Шаг ${stepNumber}`}
                                    placeholder={`Шаг ${stepNumber}...`}
                                    value={draft.text}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setDraftOptions((prev) =>
                                        prev.map((d) =>
                                          d.localId === draft.localId ? { ...d, text: val } : d,
                                        ),
                                      );
                                      if (val.trim()) {
                                        scheduleDraftOptionSave(draft.localId);
                                      }
                                    }}
                                    onBlur={() => void flushDraftOption(draft.localId)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void flushDraftOption(draft.localId);
                                        handleAddDraftOption(activeRawQuestion);
                                      }
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="qc-mini-icon del"
                                    aria-label="Удалить шаг"
                                    title="Удалить шаг"
                                    onClick={() => handleDeleteDraftOption(draft.localId)}
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            })}
                            <button
                              type="button"
                              className="qc-add-opt-btn"
                              onClick={() => handleAddDraftOption(activeRawQuestion)}
                            >
                              + Добавить шаг
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="qc-sec-label">
                            <span>Варианты ответов</span>
                            <span className="qc-sec-hint">
                              Клик по {activeEffectiveQuestion.type === "CHECKBOX" ? "галочке" : "кружку"} отмечает правильный · Enter добавит новый
                            </span>
                          </div>
                          <div className="qc-options-list">
                            {activeEffectiveQuestion.savedOptions.map((opt, idx) => {
                              const isMulti = activeEffectiveQuestion.type === "CHECKBOX";
                              const renderKey =
                                serverIdToRenderKeyRef.current.get(opt.id) ?? opt.id;
                              return (
                                <div
                                  key={renderKey}
                                  className={cn("qc-opt-row", opt.isCorrect && "correct")}
                                >
                                  <button
                                    type="button"
                                    className={cn("qc-opt-toggle", isMulti && "square")}
                                    aria-pressed={Boolean(opt.isCorrect)}
                                    aria-label={`Отметить как правильный: ${opt.text || `Вариант ${idx + 1}`}`}
                                    title="Отметить как правильный"
                                    onClick={() =>
                                      void handleToggleSavedOptionCorrect(activeRawQuestion, opt)
                                    }
                                  >
                                    {opt.isCorrect ? "✓" : ""}
                                  </button>
                                  <input
                                    type="text"
                                    data-qc-opt-key={renderKey}
                                    className="qc-opt-input"
                                    aria-label={`Вариант ${idx + 1}`}
                                    placeholder={`Вариант ${idx + 1}...`}
                                    value={opt.text}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setOptionTextDrafts((prev) => ({
                                        ...prev,
                                        [opt.id]: val,
                                      }));
                                      scheduleOptionSave(activeRawQuestion.id, opt.id);
                                    }}
                                    onBlur={() =>
                                      void flushOptionTextDraft(activeRawQuestion.id, opt.id, true)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void flushOptionTextDraft(
                                          activeRawQuestion.id,
                                          opt.id,
                                          true,
                                        );
                                        handleAddDraftOption(activeRawQuestion);
                                      }
                                    }}
                                  />
                                  {opt.isCorrect && (
                                    <span className="qc-correct-pill">Правильный</span>
                                  )}
                                  <button
                                    type="button"
                                    className="qc-mini-icon del"
                                    aria-label="Удалить вариант ответа"
                                    title="Удалить вариант"
                                    onClick={() =>
                                      void handleDeleteSavedOption(activeRawQuestion.id, opt.id)
                                    }
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            })}
                            {activeEffectiveQuestion.draftOptions.map((draft, dIdx) => {
                              const isMulti = activeEffectiveQuestion.type === "CHECKBOX";
                              const num =
                                activeEffectiveQuestion.savedOptions.length + dIdx + 1;
                              return (
                                <div
                                  key={draft.localId}
                                  className={cn("qc-opt-row", draft.isCorrect && "correct")}
                                >
                                  <button
                                    type="button"
                                    className={cn("qc-opt-toggle", isMulti && "square")}
                                    aria-pressed={draft.isCorrect}
                                    aria-label={`Отметить как правильный: Вариант ${num}`}
                                    title="Отметить как правильный"
                                    onClick={() =>
                                      handleToggleDraftOptionCorrect(activeRawQuestion, draft)
                                    }
                                  >
                                    {draft.isCorrect ? "✓" : ""}
                                  </button>
                                  <input
                                    type="text"
                                    data-qc-opt-key={draft.localId}
                                    className="qc-opt-input"
                                    aria-label={`Вариант ${num}`}
                                    placeholder={`Вариант ${num}...`}
                                    value={draft.text}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setDraftOptions((prev) =>
                                        prev.map((d) =>
                                          d.localId === draft.localId ? { ...d, text: val } : d,
                                        ),
                                      );
                                      if (val.trim()) {
                                        scheduleDraftOptionSave(draft.localId);
                                      }
                                    }}
                                    onBlur={() => void flushDraftOption(draft.localId)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void flushDraftOption(draft.localId);
                                        handleAddDraftOption(activeRawQuestion);
                                      }
                                    }}
                                  />
                                  {draft.isCorrect && (
                                    <span className="qc-correct-pill">Правильный</span>
                                  )}
                                  <button
                                    type="button"
                                    className="qc-mini-icon del"
                                    aria-label="Удалить вариант ответа"
                                    title="Удалить вариант"
                                    onClick={() => handleDeleteDraftOption(draft.localId)}
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            })}
                            <button
                              type="button"
                              className="qc-add-opt-btn"
                              onClick={() => handleAddDraftOption(activeRawQuestion)}
                            >
                              + Добавить вариант ответа
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="qc-editor-empty">
                      <p>
                        {isQuestionsLoading
                          ? "Загружаем вопросы..."
                          : "Выберите вопрос слева или создайте новый."}
                      </p>
                      {!isQuestionsLoading && (
                        <button
                          type="button"
                          className="qc-btn-primary"
                          disabled={isCreatingQuestion}
                          onClick={() => void handleCreateQuestionClick()}
                        >
                          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Добавить вопрос</span>
                        </button>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : (
            <div className="qc-preview-pane">
              <div className="qc-pv-topbar">
                <div>
                  <h2 className="qc-pv-heading">Предпросмотр глазами студента</h2>
                  {testTitle && <div className="qc-pv-subtitle">{testTitle}</div>}
                </div>
                <button
                  type="button"
                  className="qc-btn-ghost"
                  onClick={() => setIsPreviewMode(false)}
                >
                  Вернуться в редактор
                </button>
              </div>

              {effectiveQuestions.length === 0 ? (
                <div className="qc-pv-card">
                  <p style={{ color: "var(--qc-text-muted)", fontSize: "13.5px" }}>
                    В тесте пока нет вопросов.
                  </p>
                </div>
              ) : (
                effectiveQuestions.map((q, i) => {
                  const baseSeqIds = sortOptionsCanonically(q.savedOptions).map((o) => o.id);
                  const storedSeq = previewSeqOrders[q.id];
                  const validSet = new Set(baseSeqIds);
                  const orderedSeqIds =
                    storedSeq &&
                    storedSeq.length === baseSeqIds.length &&
                    storedSeq.every((id) => validSet.has(id))
                      ? storedSeq
                      : baseSeqIds;

                  return (
                    <div key={q.id} className="qc-pv-card">
                      <div className="qc-pv-head">
                        <span>
                          Вопрос {i + 1} · {TYPE_SHORT_LABELS[q.type]}
                        </span>
                        <span>{q.points} баллов</span>
                      </div>
                      <div className="qc-pv-title">{q.text.trim() || "Без названия"}</div>
                      {q.description.trim().length > 0 && (
                        <div className="qc-pv-desc">
                          <MarkdownContent content={q.description} compact />
                        </div>
                      )}
                      {q.type === "TEXT" ? (
                        <textarea
                          className="qc-pv-textarea"
                          placeholder="Введите ваш развёрнутый ответ..."
                        />
                      ) : q.type === "SEQUENCE" ? (
                        <div>
                          {orderedSeqIds.map((id, k) => {
                            const opt = q.savedOptions.find((o) => o.id === id);
                            if (!opt) return null;
                            return (
                              <div key={opt.id} className="qc-pv-opt qc-pv-opt-seq">
                                <div className="qc-pv-opt-seq-main">
                                  <span className="qc-step-badge">{k + 1}</span>
                                  <span>{opt.text || "Пустой шаг"}</span>
                                </div>
                                <div className="qc-pv-opt-seq-actions">
                                  <button
                                    type="button"
                                    className="qc-mini-icon"
                                    aria-label={`Переместить «${opt.text}» выше`}
                                    disabled={k === 0}
                                    onClick={() =>
                                      handlePreviewSequenceMove(q.id, orderedSeqIds, k, k - 1)
                                    }
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="qc-mini-icon"
                                    aria-label={`Переместить «${opt.text}» ниже`}
                                    disabled={k === orderedSeqIds.length - 1}
                                    onClick={() =>
                                      handlePreviewSequenceMove(q.id, orderedSeqIds, k, k + 1)
                                    }
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div>
                          {q.allOptionsForValidation.map((opt, k) => (
                            <label key={"id" in opt ? opt.id : opt.localId} className="qc-pv-opt">
                              <input
                                type={q.type === "RADIO" ? "radio" : "checkbox"}
                                name={`pv-${q.id}`}
                                className="h-4 w-4 shrink-0 accent-[#2563eb]"
                              />
                              <span>{opt.text || `Вариант ${k + 1}`}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
