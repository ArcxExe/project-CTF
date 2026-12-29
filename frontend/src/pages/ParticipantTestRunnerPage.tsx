import { useEffect, useState, useCallback, useRef } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, Clock, ListChecks, Play, Target } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { QUIZ_DRAFT_STORAGE_PREFIX } from "@/shared/api/client";
import { cn } from "@/shared/lib/cn";
import { stripMarkdown } from "@/shared/lib/markdown";
import { testsApi, computeInitialRemainingMs } from "@/shared/api/services/tests";
import type {
  QuizQuestion,
  QuizAttempt,
  CtfTest,
  StudentQuizReview,
} from "@/shared/api/services/tests";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import "./pages.css";

interface TimerAnchor {
  attemptId: string;
  initialRemainingMs: number;
  anchoredAtPerfMs: number;
}

type DraftSaveStatus = "idle" | "saving" | "saved" | "error";

const AUTO_SUBMIT_RETRY_INTERVAL_MS = 4000;
const MAX_AUTO_SUBMIT_RETRIES = 20;
const DRAFT_SAVE_DEBOUNCE_MS = 600;

const buildDraftStorageKey = (userId: string | undefined, attemptId: string | undefined): string | null => {
  if (!userId || !attemptId) {
    return null;
  }
  return `${QUIZ_DRAFT_STORAGE_PREFIX}${userId}_${attemptId}`;
};

const isAttemptSubmitted = (status?: QuizAttempt["status"]): boolean =>
  status === "COMPLETED" || status === "PENDING_REVIEW";

const MAX_TEXT_ANSWER_LENGTH = 10000;

const sanitizeHydratedAnswers = (
  raw: Record<string, string[]> | null | undefined,
  loadedQuestions: QuizQuestion[],
): Record<string, string[]> => {
  if (!raw || typeof raw !== "object") {
    return {};
  }
  const sanitized: Record<string, string[]> = {};
  for (const question of loadedQuestions) {
    const candidate = raw[question.id];
    if (!Array.isArray(candidate)) {
      continue;
    }
    if (question.type === "TEXT") {
      const firstText = candidate.find((item) => typeof item === "string" && item.trim().length > 0);
      if (firstText) {
        sanitized[question.id] = [firstText];
      }
      continue;
    }
    const validOptionIds = new Set(question.options.map((opt) => opt.id));
    const validOptionIdsLower = new Map(question.options.map((opt) => [opt.id.toLowerCase(), opt.id]));
    const filtered: string[] = [];
    for (const item of candidate) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      const canonicalId = validOptionIds.has(trimmed)
        ? trimmed
        : validOptionIdsLower.get(trimmed.toLowerCase());
      if (canonicalId && !filtered.includes(canonicalId)) {
        filtered.push(canonicalId);
      }
    }
    if (filtered.length > 0) {
      sanitized[question.id] = question.type === "RADIO" ? [filtered[0]] : filtered;
    }
  }
  return sanitized;
};

export const ParticipantTestRunnerPage = () => {
  const { testId } = useParams();
  const navigate = useNavigate();
  const { push } = useToastStore();
  const currentUserId = useAuthStore((state) => state.currentUser?.id);

  const [test, setTest] = useState<CtfTest | null>(null);
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [submittedAttempts, setSubmittedAttempts] = useState<QuizAttempt[]>([]);
  const [selectedReviewAttemptId, setSelectedReviewAttemptId] = useState<string | null>(null);
  const [isRetakeConfirmOpen, setIsRetakeConfirmOpen] = useState(false);
  const [studentReview, setStudentReview] = useState<StudentQuizReview | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const answersRef = useRef<Record<string, string[]>>(answers);
  answersRef.current = answers;
  const attemptRef = useRef<QuizAttempt | null>(attempt);
  attemptRef.current = attempt;
  const isSubmittingRef = useRef(false);
  const isHydratedRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const isMountedRef = useRef(true);
  const draftSaveSeqRef = useRef(0);
  const autoSubmittedAttemptIdRef = useRef<string | null>(null);
  const autoSubmitRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmitRetriesRef = useRef(0);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRetryingAutoSubmit, setIsRetryingAutoSubmit] = useState(false);
  const [sequenceInputs, setSequenceInputs] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitConfirmOpen, setIsSubmitConfirmOpen] = useState(false);
  const [draftSaveStatus, setDraftSaveStatus] = useState<DraftSaveStatus>("idle");
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [timerAnchor, setTimerAnchor] = useState<TimerAnchor | null>(null);

  const clearAutoSubmitRetryTimer = useCallback(() => {
    if (autoSubmitRetryTimerRef.current !== null) {
      clearTimeout(autoSubmitRetryTimerRef.current);
      autoSubmitRetryTimerRef.current = null;
    }
    setIsRetryingAutoSubmit(false);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearAutoSubmitRetryTimer();
      if (draftSaveTimerRef.current !== null) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [clearAutoSubmitRetryTimer]);

  const activateQuizAttempt = useCallback(
    async (currentTest: CtfTest, isCancelled?: () => boolean) => {
      const targetTestId = currentTest.id;
      setStudentReview(null);
      setSelectedReviewAttemptId(null);
      const newAttempt = await testsApi.startQuiz(targetTestId);
      const attemptReceivedAtPerfMs = performance.now();
      if (isCancelled?.() || !isMountedRef.current) return;

      if (isAttemptSubmitted(newAttempt.status)) {
        setAttempt(newAttempt);
        return;
      }

      const loadedQuestions = await testsApi.getQuestions(targetTestId);
      if (isCancelled?.() || !isMountedRef.current) return;

      // Hydrate saved answers from user+attempt scoped localStorage (or server draft fallback)
      const scopedDraftKey = buildDraftStorageKey(currentUserId, newAttempt.id);
      let parsedLocalDraft: Record<string, string[]> | null = null;
      if (scopedDraftKey) {
        const savedAnswers = localStorage.getItem(scopedDraftKey);
        if (savedAnswers) {
          try {
            const parsed = JSON.parse(savedAnswers) as Record<string, string[]>;
            if (parsed && typeof parsed === "object") {
              parsedLocalDraft = parsed;
            }
          } catch (e) {
            console.error("Failed to parse saved answers", e);
          }
        }
      }

      const sourceDraft =
        parsedLocalDraft && Object.keys(parsedLocalDraft).length > 0
          ? parsedLocalDraft
          : newAttempt.draftAnswers ?? null;
      const hydratedAnswers = sanitizeHydratedAnswers(sourceDraft, loadedQuestions);
      const hydratedInputs: Record<string, string> = {};
      loadedQuestions.forEach((q) => {
        if (q.type === "SEQUENCE") {
          const ans = hydratedAnswers[q.id] || [];
          const indices = ans
            .map((id: string) => {
              const idx = q.options.findIndex((opt) => opt.id === id);
              return idx !== -1 ? String(idx + 1) : "";
            })
            .filter(Boolean);
          if (indices.length > 0) {
            hydratedInputs[q.id] = indices.join(", ");
          }
        }
      });

      answersRef.current = hydratedAnswers;
      hasUserEditedRef.current = false;
      isHydratedRef.current = true;
      setDraftSaveStatus("idle");
      setQuestions(loadedQuestions);
      setAnswers(hydratedAnswers);
      setSequenceInputs(hydratedInputs);

      const initialRemainingMs = computeInitialRemainingMs(newAttempt, currentTest.timeLimitMinutes);
      if (initialRemainingMs !== null) {
        setTimerAnchor({
          attemptId: newAttempt.id,
          initialRemainingMs,
          anchoredAtPerfMs: attemptReceivedAtPerfMs,
        });
        setTimeLeft(initialRemainingMs);
      } else {
        setTimerAnchor(null);
        setTimeLeft(null);
      }

      setAttempt(newAttempt);
    },
    [currentUserId],
  );

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    isHydratedRef.current = false;
    hasUserEditedRef.current = false;
    draftSaveSeqRef.current += 1;
    autoSubmittedAttemptIdRef.current = null;
    autoSubmitRetriesRef.current = 0;
    clearAutoSubmitRetryTimer();
    setAttempt(null);
    setSubmittedAttempts([]);
    setSelectedReviewAttemptId(null);
    setIsRetakeConfirmOpen(false);
    setStudentReview(null);
    setQuestions([]);
    setAnswers({});
    setSequenceInputs({});
    setTimerAnchor(null);
    setTimeLeft(null);
    setStartError(null);
    setIsStarting(false);
    setIsSubmitConfirmOpen(false);
    setDraftSaveStatus("idle");

    // Clean up any legacy unscoped key from shared browsers (#112)
    try {
      localStorage.removeItem(`${QUIZ_DRAFT_STORAGE_PREFIX}${testId}`);
    } catch {
      // Ignore storage access errors
    }

    const loadData = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [publishedTests, existingAttempts] = await Promise.all([
          testsApi.getPublished(),
          testsApi.getAttempts().catch(() => [] as QuizAttempt[]),
        ]);
        if (cancelled) return;

        const currentTest = publishedTests.find((t) => t.id === testId);
        if (!currentTest) throw new Error("Тест не найден или ещё не опубликован");
        setTest(currentTest);

        const submitted = existingAttempts
          .filter((a) => a.quizId === testId && isAttemptSubmitted(a.status))
          .sort((a, b) => {
            const numDiff = (a.attemptNumber ?? 1) - (b.attemptNumber ?? 1);
            if (numDiff !== 0) return numDiff;
            const aTime = new Date(a.completedAt || a.startedAt || 0).getTime();
            const bTime = new Date(b.completedAt || b.startedAt || 0).getTime();
            return aTime - bTime;
          });
        setSubmittedAttempts(submitted);

        const inProgressAttempt = existingAttempts.find(
          (a) => a.quizId === testId && a.status === "IN_PROGRESS",
        );
        if (inProgressAttempt) {
          await activateQuizAttempt(currentTest, () => cancelled);
          return;
        }

        if (submitted.length > 0) {
          setAttempt(submitted[submitted.length - 1]);
        }
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "Ошибка загрузки теста";
        setLoadError(message);
        push({
          title: message,
          variant: "error",
        });
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadData();
    return () => {
      cancelled = true;
    };
  }, [testId, currentUserId, push, clearAutoSubmitRetryTimer, activateQuizAttempt]);

  const handleStartQuiz = useCallback(async () => {
    if (!test || isStarting) return;
    setIsStarting(true);
    setStartError(null);
    try {
      await activateQuizAttempt(test);
    } catch (error) {
      if (!isMountedRef.current) return;
      const message = error instanceof Error ? error.message : "Не удалось начать тест";
      setStartError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      if (isMountedRef.current) {
        setIsStarting(false);
      }
    }
  }, [test, isStarting, activateQuizAttempt, push]);

  const handleSubmit = useCallback(
    async (
      isAuto = false,
      overrideAnswers?: Record<string, string[]>,
      suppressErrorToast = false,
    ): Promise<boolean> => {
      const currentAttempt = attemptRef.current;
      if (!currentAttempt || isAttemptSubmitted(currentAttempt.status) || isSubmittingRef.current || !testId) {
        return Boolean(isAttemptSubmitted(currentAttempt?.status));
      }

      isSubmittingRef.current = true;
      setIsSubmitting(true);
      try {
        if (draftSaveTimerRef.current !== null) {
          clearTimeout(draftSaveTimerRef.current);
          draftSaveTimerRef.current = null;
        }
        const payloadAnswers = overrideAnswers ?? answersRef.current;
        const result = await testsApi.submitAnswers(testId, payloadAnswers);
        clearAutoSubmitRetryTimer();
        setSelectedReviewAttemptId(null);
        setSubmittedAttempts((prev) => {
          const filtered = prev.filter((item) => item.id !== result.id);
          return [...filtered, result].sort((a, b) => (a.attemptNumber ?? 1) - (b.attemptNumber ?? 1));
        });
        setAttempt(result);
        const scopedKey = buildDraftStorageKey(currentUserId, currentAttempt.id);
        if (scopedKey) {
          localStorage.removeItem(scopedKey);
        }
        localStorage.removeItem(`${QUIZ_DRAFT_STORAGE_PREFIX}${testId}`);

        if (result.autoClosedByTimeout) {
          push({
            title:
              "Время на прохождение теста истекло: опоздавший запрос не принят, результат рассчитан по сохранённому черновику.",
            variant: "info",
          });
        } else {
          push({
            title: `Ответы ${isAuto ? "автоматически отправлены" : "сохранены"}!`,
            variant: "success",
          });
        }
        return true;
      } catch (error) {
        if (!suppressErrorToast) {
          push({
            title: error instanceof Error ? error.message : "Ошибка при отправке ответов",
            variant: "error",
          });
        }
        return false;
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [testId, currentUserId, push, clearAutoSubmitRetryTimer],
  );

  const triggerAutoSubmitWithRetryRef = useRef<() => void>(() => {});
  triggerAutoSubmitWithRetryRef.current = () => {
    const activeAttempt = attemptRef.current;
    if (!activeAttempt || isAttemptSubmitted(activeAttempt.status)) {
      clearAutoSubmitRetryTimer();
      return;
    }

    const attemptNumber = autoSubmitRetriesRef.current;
    void handleSubmit(true, answersRef.current, attemptNumber > 0).then((succeeded) => {
      if (succeeded) {
        clearAutoSubmitRetryTimer();
        return;
      }
      const latestAttempt = attemptRef.current;
      if (!latestAttempt || isAttemptSubmitted(latestAttempt.status)) {
        clearAutoSubmitRetryTimer();
        return;
      }
      if (autoSubmitRetriesRef.current < MAX_AUTO_SUBMIT_RETRIES) {
        autoSubmitRetriesRef.current += 1;
        setIsRetryingAutoSubmit(true);
        if (autoSubmitRetryTimerRef.current !== null) {
          clearTimeout(autoSubmitRetryTimerRef.current);
        }
        autoSubmitRetryTimerRef.current = setTimeout(() => {
          triggerAutoSubmitWithRetryRef.current();
        }, AUTO_SUBMIT_RETRY_INTERVAL_MS);
      } else {
        autoSubmittedAttemptIdRef.current = null;
        setIsRetryingAutoSubmit(false);
      }
    });
  };

  useEffect(() => {
    if (!testId || !attempt || !isAttemptSubmitted(attempt.status)) {
      return;
    }
    let cancelled = false;
    void testsApi
      .getMyReview(testId, selectedReviewAttemptId ?? undefined)
      .then((review) => {
        if (!cancelled) {
          setStudentReview(review);
        }
      })
      .catch(() => {
        // Optional breakdown; do not block summary rendering
      });
    return () => {
      cancelled = true;
    };
  }, [testId, attempt?.id, attempt?.status, selectedReviewAttemptId]);

  // Monotonic server-synced timer effect (decoupled from submit callbacks to prevent retry loops)
  useEffect(() => {
    if (!attempt || isAttemptSubmitted(attempt.status) || !timerAnchor || timerAnchor.attemptId !== attempt.id) {
      return;
    }

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const updateTimer = () => {
      const elapsedMs = Math.max(0, performance.now() - timerAnchor.anchoredAtPerfMs);
      const remaining = Math.max(0, timerAnchor.initialRemainingMs - elapsedMs);
      setTimeLeft(remaining);
      if (remaining <= 0) {
        if (intervalId !== null) {
          clearInterval(intervalId);
          intervalId = null;
        }
        if (autoSubmittedAttemptIdRef.current !== attempt.id) {
          autoSubmittedAttemptIdRef.current = attempt.id;
          autoSubmitRetriesRef.current = 0;
          triggerAutoSubmitWithRetryRef.current();
        }
      }
    };

    updateTimer();
    const initialElapsed = Math.max(0, performance.now() - timerAnchor.anchoredAtPerfMs);
    if (timerAnchor.initialRemainingMs - initialElapsed > 0) {
      intervalId = setInterval(updateTimer, 1000);
    }
    return () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
    };
  }, [attempt?.id, attempt?.status, timerAnchor]);

  const isTimeExpired = timeLeft !== null && timeLeft <= 0;

  useEffect(() => {
    if (isTimeExpired || isAttemptSubmitted(attempt?.status)) {
      setIsSubmitConfirmOpen(false);
    }
  }, [isTimeExpired, attempt?.status]);

  const saveDraftNow = useCallback(async () => {
    if (!testId || attemptRef.current?.status !== "IN_PROGRESS" || isSubmittingRef.current) {
      return;
    }
    const seq = ++draftSaveSeqRef.current;
    setDraftSaveStatus("saving");
    try {
      await testsApi.saveDraft(testId, answersRef.current);
      if (isMountedRef.current && seq === draftSaveSeqRef.current) {
        setDraftSaveStatus("saved");
      }
    } catch {
      if (isMountedRef.current && seq === draftSaveSeqRef.current) {
        setDraftSaveStatus("error");
      }
    }
  }, [testId]);

  // Save answers to user+attempt scoped localStorage AND debounce server draft sync while timer is active
  useEffect(() => {
    if (
      !isHydratedRef.current ||
      !hasUserEditedRef.current ||
      !attempt ||
      attempt.status !== "IN_PROGRESS" ||
      !testId ||
      isTimeExpired
    ) {
      return;
    }
    const scopedKey = buildDraftStorageKey(currentUserId, attempt.id);
    if (scopedKey) {
      try {
        localStorage.setItem(scopedKey, JSON.stringify(answers));
      } catch {
        // Ignore storage quota errors
      }
    }

    setDraftSaveStatus("saving");
    if (draftSaveTimerRef.current !== null) {
      clearTimeout(draftSaveTimerRef.current);
    }
    draftSaveTimerRef.current = setTimeout(() => {
      void saveDraftNow();
    }, DRAFT_SAVE_DEBOUNCE_MS);

    return () => {
      if (draftSaveTimerRef.current !== null) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [answers, attempt, testId, currentUserId, isTimeExpired, saveDraftNow]);

  const areInputsLocked = isSubmitting || isTimeExpired;

  const handleTextAnswerChange = (questionId: string, value: string) => {
    if (areInputsLocked) return;
    hasUserEditedRef.current = true;
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value.length > 0 ? [value] : [],
    }));
  };

  const handleAnswerChange = (questionId: string, value: string, type: "RADIO" | "CHECKBOX" | "SEQUENCE") => {
    if (areInputsLocked) return;
    hasUserEditedRef.current = true;
    setAnswers((prev) => {
      if (type === "RADIO") {
        return { ...prev, [questionId]: [value] };
      }
      if (type === "CHECKBOX") {
        const current = prev[questionId] || [];
        const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
        return { ...prev, [questionId]: next };
      }
      return prev;
    });
  };

  const handleSequenceInputChange = (questionId: string, text: string, options: QuizQuestion["options"]) => {
    if (areInputsLocked) return;
    hasUserEditedRef.current = true;
    setSequenceInputs((prev) => ({ ...prev, [questionId]: text }));

    const tokens = text.split(/[\s,]+/).filter(Boolean);
    const selectedIds: string[] = [];
    tokens.forEach((token) => {
      const num = parseInt(token, 10);
      if (!isNaN(num) && num >= 1 && num <= options.length) {
        const opt = options[num - 1];
        if (opt && !selectedIds.includes(opt.id)) {
          selectedIds.push(opt.id);
        }
      }
    });

    setAnswers((prev) => ({ ...prev, [questionId]: selectedIds }));
  };

  const getSequenceOrder = (question: QuizQuestion, currentAnswer: string[] | undefined): string[] => {
    const allIds = question.options.map((opt) => opt.id);
    if (!currentAnswer || currentAnswer.length === 0) {
      return allIds;
    }
    const existingSet = new Set(currentAnswer);
    return [...currentAnswer.filter((id) => allIds.includes(id)), ...allIds.filter((id) => !existingSet.has(id))];
  };

  const applySequenceOrder = (question: QuizQuestion, orderedIds: string[]) => {
    if (areInputsLocked) return;
    hasUserEditedRef.current = true;
    setAnswers((prev) => ({ ...prev, [question.id]: orderedIds }));
    const indices = orderedIds
      .map((id) => {
        const idx = question.options.findIndex((opt) => opt.id === id);
        return idx !== -1 ? String(idx + 1) : "";
      })
      .filter(Boolean);
    setSequenceInputs((prev) => ({ ...prev, [question.id]: indices.join(", ") }));
  };

  const handleSequenceMove = (question: QuizQuestion, fromIndex: number, toIndex: number) => {
    if (areInputsLocked) return;
    const currentOrder = getSequenceOrder(question, answers[question.id]);
    if (toIndex < 0 || toIndex >= currentOrder.length || fromIndex === toIndex) {
      return;
    }
    const nextOrder = [...currentOrder];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    applySequenceOrder(question, nextOrder);
  };

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (isLoading) return <Loader label="Подготовка теста..." />;
  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader title={test?.title ?? "Не удалось открыть тест"} />
        <Card>
          <div className="space-y-4">
            <p className="text-sm font-semibold text-danger">{loadError}</p>
            <p className="text-sm text-muted-foreground">
              Проверьте статус вашей учётной записи в профиле или выберите другой доступный тест.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button className="w-full sm:w-auto" onClick={() => navigate("/participant/test")}>
                К списку тестов
              </Button>
              <Button
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => navigate("/participant/competition")}
              >
                К соревнованию
              </Button>
              <Button
                variant="ghost"
                className="w-full sm:w-auto"
                onClick={() => navigate("/participant/profile")}
              >
                Открыть профиль
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }
  if (!test) return null;

  const isTimerDanger = timeLeft !== null && timeLeft <= 60000;
  const answeredCount = questions.filter((q) =>
    q.type === "TEXT"
      ? (answers[q.id]?.[0]?.trim().length ?? 0) > 0
      : (answers[q.id]?.length ?? 0) > 0,
  ).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  if (!attempt) {
    return (
      <div className="space-y-5">
        <PageHeader
          title={test.title}
          subtitle={test.description ? stripMarkdown(test.description) : undefined}
        />

        <Card>
          <div className="space-y-5">
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">Перед началом теста</h2>
              {test.description && test.description.trim().length > 0 ? (
                <div className="rounded-sm border border-border bg-muted/40 px-4 py-3 text-sm">
                  <MarkdownContent content={test.description} compact />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Ознакомьтесь с параметрами теста и нажмите «Начать тест», когда будете готовы.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-semibold text-muted-foreground tabular-nums">
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-3 py-1.5">
                <ListChecks className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Вопросов: {test.questionsCount}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-3 py-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {test.timeLimitMinutes > 0
                  ? `Лимит времени: ${test.timeLimitMinutes} мин`
                  : "Без ограничения по времени"}
              </span>
              {test.maxScore > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-3 py-1.5">
                  <Target className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Макс. балл: {test.maxScore}
                </span>
              )}
              {typeof test.passingScore === "number" && test.passingScore > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-3 py-1.5">
                  Проходной балл: {test.passingScore}
                </span>
              )}
              {test.requiredForCtfAccess && test.competitionId && (
                <Badge tone="info">Требуется для допуска к CTF</Badge>
              )}
            </div>

            <div className="rounded-sm border border-border bg-muted/60 px-4 py-3 text-sm leading-relaxed text-muted-foreground">
              {test.timeLimitMinutes > 0
                ? "После нажатия кнопки «Начать тест» запустится таймер. Отсчёт времени не останавливается при закрытии страницы, а ответы автоматически сохраняются в черновик."
                : "После нажатия кнопки «Начать тест» откроются вопросы теста. Ваши ответы будут автоматически сохраняться в черновик."}
            </div>

            {startError && (
              <div
                role="alert"
                className="rounded-sm border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
              >
                {startError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={isStarting}
                onClick={() => navigate("/participant/test")}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>К списку тестов</span>
              </Button>
              <Button
                type="button"
                className="w-full sm:w-auto"
                disabled={isStarting}
                onClick={() => void handleStartQuiz()}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{isStarting ? "Запуск теста..." : "Начать тест"}</span>
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader title={test.title} subtitle={test.description ? stripMarkdown(test.description) : undefined} />

      {attempt?.status === "PENDING_REVIEW" ? (
        <div className="space-y-5">
          <Card>
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Clock className="h-6 w-6 shrink-0 text-warning" aria-hidden="true" />
                <h2 className="text-xl font-bold text-foreground">Работа отправлена на проверку</h2>
              </div>
              {attempt.autoClosedByTimeout && (
                <div
                  role="alert"
                  className="rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-3.5 py-2.5 text-sm font-semibold text-warning"
                >
                  Попытка была закрыта автоматически по истечении лимита времени.
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Тест содержит вопросы со свободным ответом. Преподаватель проверит ваши ответы,
                после чего итоговый балл появится здесь и в рейтинге.
              </p>
              {test.requiredForCtfAccess && test.competitionId && (
                <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5 text-sm text-muted-foreground">
                  Доступ к связанному CTF откроется после завершения проверки преподавателем с баллом не ниже проходного ({test.passingScore ?? 0}).
                </div>
              )}
              <div>
                <Button className="w-full sm:w-auto" onClick={() => navigate("/participant/test")}>
                  Вернуться к списку тестов
                </Button>
              </div>
            </div>
          </Card>

          {studentReview && studentReview.answersVisible === false ? (
            <Card>
              <p className="text-sm text-muted-foreground">
                Просмотр вопросов и ответов скрыт настройками теста.
              </p>
            </Card>
          ) : studentReview && studentReview.answers.length > 0 ? (
            <Card>
              <div className="space-y-4">
                <h3 className="text-base font-semibold text-foreground">Ваши отправленные ответы</h3>
                <div className="space-y-3">
                  {studentReview.answers.map((item, idx) => (
                    <div
                      key={item.questionId}
                      className="space-y-2 rounded-sm border border-border bg-bg p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
                          <span className="mr-1.5 tabular-nums text-primary">{idx + 1}.</span>
                          {item.text}
                        </p>
                        <Badge tone="warning">Ожидает проверки</Badge>
                      </div>
                      {item.description && item.description.trim().length > 0 && (
                        <div className="rounded-sm border border-border/60 bg-surface/60 px-3 py-2 text-sm">
                          <MarkdownContent content={item.description} compact />
                        </div>
                      )}
                      {item.type === "TEXT" ? (
                        <div className="whitespace-pre-wrap break-words rounded-sm border border-border bg-surface p-2.5 text-sm text-foreground">
                          {item.textAnswer || <span className="text-muted-foreground">Ответ не дан</span>}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {item.selectedOptionTexts.length > 0
                            ? `Выбрано: ${item.selectedOptionTexts.join(", ")}`
                            : "Ответ не дан"}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      ) : attempt?.status === "COMPLETED" ? (() => {
        const completedCount = submittedAttempts.filter((a) => a.status === "COMPLETED").length || 1;
        const hasPendingAttempt = submittedAttempts.some((a) => a.status === "PENDING_REVIEW");
        const allowedAttempts = (test.maxAttempts ?? 1) + (test.studentExtraAttempts ?? 0);
        const canRetake = !hasPendingAttempt && completedCount < allowedAttempts;
        const displayedAttempt =
          (selectedReviewAttemptId
            ? submittedAttempts.find((a) => a.id === selectedReviewAttemptId)
            : null) ?? attempt;
        const displayedScore = studentReview?.score ?? displayedAttempt?.score ?? 0;
        const finalScore = attempt?.score ?? 0;
        const maxScore =
          test.maxScore > 0
            ? test.maxScore
            : studentReview?.maxScore ?? questions.reduce((acc, q) => acc + (q.points || 0), 0);
        const visibleUntilFormatted = studentReview?.answersVisibleUntil
          ? new Date(studentReview.answersVisibleUntil).toLocaleString("ru-RU", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : null;

        return (
        <div className="space-y-5">
          <Card>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden="true" />
                  <h2 className="text-xl font-bold text-foreground">Тест завершен</h2>
                </div>
                {(allowedAttempts > 1 || submittedAttempts.length > 1) && (
                  <Badge tone="neutral" className="tabular-nums">
                    Попытка #{displayedAttempt?.attemptNumber ?? 1} из {allowedAttempts}
                  </Badge>
                )}
              </div>
              {submittedAttempts.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {[...submittedAttempts].reverse().map((sa) => {
                    const isSelected = (selectedReviewAttemptId ?? attempt.id) === sa.id;
                    const isLatest = sa.id === attempt.id;
                    return (
                      <button
                        key={sa.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedReviewAttemptId(sa.id)}
                        className={cn(
                          "rounded-sm border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                          isSelected
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-muted text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Попытка #{sa.attemptNumber ?? 1}
                        {isLatest ? " (итоговая)" : ""} · {sa.score} б.
                      </button>
                    );
                  })}
                </div>
              )}
              {displayedAttempt?.autoClosedByTimeout && (
                <div
                  role="alert"
                  className="rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-3.5 py-2.5 text-sm font-semibold text-warning"
                >
                  Попытка была закрыта автоматически по истечении лимита времени.
                </div>
              )}
              <p className="text-base text-foreground">
                Ваш результат:{" "}
                <strong className="tabular-nums">
                  {displayedScore}
                  {maxScore > 0
                    ? ` из ${maxScore} баллов (${Math.min(100, Math.round((displayedScore / maxScore) * 1000) / 10)}%)`
                    : " баллов"}
                </strong>
              </p>
              {(studentReview?.reviewComment || displayedAttempt?.reviewComment) && (
                <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5 text-sm text-foreground">
                  <span className="font-semibold">Комментарий преподавателя: </span>
                  {studentReview?.reviewComment ?? displayedAttempt?.reviewComment}
                </div>
              )}
              {test.requiredForCtfAccess && test.competitionId && (() => {
                const passing = test.passingScore ?? 0;
                const passedForCtf = finalScore >= passing;
                return passedForCtf ? (
                  <div
                    role="status"
                    className="rounded-sm border border-success/30 bg-success/10 px-3.5 py-2.5 text-sm font-medium text-success tabular-nums"
                  >
                    Допуск к CTF получен (набрано {finalScore} из проходных {passing} б.).
                  </div>
                ) : (
                  <div
                    role="alert"
                    className="rounded-sm border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm font-medium text-danger tabular-nums"
                  >
                    Проходной балл для допуска к CTF не набран ({finalScore} из {passing} б.).
                  </div>
                );
              })()}
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {test.requiredForCtfAccess &&
                  test.competitionId &&
                  finalScore >= (test.passingScore ?? 0) && (
                    <Button
                      className="w-full sm:w-auto"
                      onClick={() =>
                        navigate(`/participant/ctf?ctf=${encodeURIComponent(test.competitionId!)}`)
                      }
                    >
                      Перейти к CTF
                    </Button>
                  )}
                {canRetake && (
                  <Button
                    variant={
                      test.requiredForCtfAccess &&
                      test.competitionId &&
                      finalScore >= (test.passingScore ?? 0)
                        ? "secondary"
                        : "primary"
                    }
                    className="w-full sm:w-auto"
                    disabled={isStarting}
                    onClick={() => setIsRetakeConfirmOpen(true)}
                  >
                    Пройти повторно (попытка {completedCount + 1} из {allowedAttempts})
                  </Button>
                )}
                <Button
                  variant={
                    canRetake ||
                    (test.requiredForCtfAccess &&
                      test.competitionId &&
                      finalScore >= (test.passingScore ?? 0))
                      ? "secondary"
                      : "primary"
                  }
                  className="w-full sm:w-auto"
                  onClick={() => navigate("/participant/test")}
                >
                  Вернуться к списку тестов
                </Button>
              </div>
            </div>
          </Card>

          {studentReview && studentReview.answersVisible === false ? (
            <Card>
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {visibleUntilFormatted
                    ? `Срок просмотра вопросов и ответов истёк (${visibleUntilFormatted}). Доступны итоговый балл и комментарии преподавателя.`
                    : "Просмотр вопросов и ответов скрыт настройками теста. Доступны итоговый балл и комментарии преподавателя."}
                </p>
                {studentReview.answers.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-foreground">
                      Комментарии к заданиям
                    </h3>
                    <div className="space-y-2">
                      {studentReview.answers.map((item, idx) => (
                        <div
                          key={item.questionId}
                          className="rounded-sm border border-border bg-bg px-3.5 py-2.5 text-sm text-foreground"
                        >
                          <span className="font-semibold text-primary tabular-nums">
                            Задание {item.questionNumber ?? idx + 1}.
                          </span>{" "}
                          <span className="whitespace-pre-wrap break-words">
                            {item.manualComment}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ) : studentReview && studentReview.answers.length > 0 ? (
            <Card>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-foreground">Разбор ответов</h3>
                  {visibleUntilFormatted && (
                    <Badge tone="neutral" className="tabular-nums">
                      Ответы доступны до {visibleUntilFormatted}
                    </Badge>
                  )}
                </div>
                <div className="space-y-3">
                  {studentReview.answers.map((item, idx) => {
                    const verdictTone =
                      item.verdict === "CORRECT"
                        ? "success"
                        : item.verdict === "PARTIAL"
                          ? "warning"
                          : "danger";
                    const verdictLabel =
                      item.verdict === "CORRECT"
                        ? "Верно"
                        : item.verdict === "PARTIAL"
                          ? "Частично"
                          : "Неверно";
                    return (
                      <div
                        key={item.questionId}
                        className="space-y-2 rounded-sm border border-border bg-bg p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
                            <span className="mr-1.5 tabular-nums text-primary">{idx + 1}.</span>
                            {item.text}
                          </p>
                          <div className="flex shrink-0 items-center gap-2">
                            {item.verdict && <Badge tone={verdictTone}>{verdictLabel}</Badge>}
                            <Badge tone="neutral" className="tabular-nums">
                              {item.awardedPoints ?? 0} / {item.maxPoints} б.
                            </Badge>
                          </div>
                        </div>
                        {item.description && item.description.trim().length > 0 && (
                          <div className="rounded-sm border border-border/60 bg-surface/60 px-3 py-2 text-sm">
                            <MarkdownContent content={item.description} compact />
                          </div>
                        )}
                        {item.type === "TEXT" ? (
                          <div className="whitespace-pre-wrap break-words rounded-sm border border-border bg-surface p-2.5 text-sm text-foreground">
                            {item.textAnswer || <span className="text-muted-foreground">Ответ не дан</span>}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {item.selectedOptionTexts.length > 0
                              ? `Ваш ответ: ${item.selectedOptionTexts.join(", ")}`
                              : "Ответ не дан"}
                          </p>
                        )}
                        {item.manualComment && (
                          <div className="rounded-sm border border-border bg-muted px-3 py-2 text-xs text-foreground">
                            <span className="font-semibold">Комментарий преподавателя: </span>
                            {item.manualComment}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          ) : null}

          <ConfirmModal
            isOpen={isRetakeConfirmOpen}
            title="Начать повторную попытку?"
            variant="warning"
            confirmLabel="Начать попытку"
            cancelLabel="Отмена"
            isLoading={isStarting}
            description={
              <p>
                Результат новой попытки перезапишет предыдущий балл в ведомости, рейтинге и допуске
                к CTF — даже если он окажется ниже.
              </p>
            }
            onCancel={() => {
              if (!isStarting) {
                setIsRetakeConfirmOpen(false);
              }
            }}
            onConfirm={async () => {
              setIsRetakeConfirmOpen(false);
              await handleStartQuiz();
            }}
          />
        </div>
        );
      })() : (
        <div className="space-y-5">
          <div
            data-testid="test-runner-sticky-bar"
            className={cn(
              "sticky top-14 z-20 rounded-md border bg-surface px-4 py-3 shadow-soft lg:top-0",
              isTimerDanger ? "border-danger" : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground tabular-nums">
                  <ListChecks className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    Отвечено:{" "}
                    <strong>
                      {answeredCount} / {questions.length}
                    </strong>
                  </span>
                </div>

                {draftSaveStatus === "saving" && (
                  <span role="status" aria-live="polite">
                    <Badge tone="info">Сохраняется…</Badge>
                  </span>
                )}
                {draftSaveStatus === "saved" && (
                  <span role="status" aria-live="polite">
                    <Badge tone="success">Черновик сохранён</Badge>
                  </span>
                )}
                {draftSaveStatus === "error" && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-flex flex-wrap items-center gap-2"
                  >
                    <Badge tone="danger">Не удалось сохранить черновик</Badge>
                    <button
                      type="button"
                      disabled={isSubmitting || isTimeExpired}
                      onClick={() => void saveDraftNow()}
                      className="text-xs font-semibold text-primary underline underline-offset-2 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      Повторить
                    </button>
                  </div>
                )}
              </div>

              {attempt?.status === "IN_PROGRESS" && timeLeft !== null && (
                <div
                  role="timer"
                  aria-live="off"
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-sm font-bold tabular-nums",
                    isTimerDanger
                      ? "border-danger/40 bg-danger/[0.12] text-danger font-bold"
                      : "border-border bg-muted text-foreground",
                  )}
                >
                  {isTimerDanger && (
                    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-75 motion-reduce:animate-none" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-danger" />
                    </span>
                  )}
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Осталось: {formatTime(timeLeft)}</span>
                </div>
              )}
            </div>

            {questions.length > 0 && (
              <div
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={answeredCount}
                aria-valuemin={0}
                aria-valuemax={questions.length}
                aria-label="Прогресс ответов"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>

          {isTimeExpired && (
            <div
              role="alert"
              className="rounded-md border border-red-500/30 bg-red-500/[0.12] px-4 py-3 text-sm font-semibold text-danger"
            >
              {isRetryingAutoSubmit
                ? "Время вышло — редактирование ответов заблокировано. Сбой сети, повторяем автоматическую отправку..."
                : "Время вышло — редактирование ответов заблокировано, отправляем зафиксированные ответы..."}
            </div>
          )}

          {questions.map((q, index) => {
            const isAnswered =
              q.type === "TEXT"
                ? (answers[q.id]?.[0]?.trim().length ?? 0) > 0
                : (answers[q.id]?.length ?? 0) > 0;
            const orderedIds = q.type === "SEQUENCE" ? getSequenceOrder(q, answers[q.id]) : [];

            return (
              <Card key={q.id}>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 flex-1 break-words text-base font-semibold leading-snug text-foreground sm:text-lg">
                      <span className="mr-1.5 tabular-nums text-primary">{index + 1}.</span>
                      {q.text}
                    </h3>
                    <div className="flex shrink-0 items-center gap-2">
                      {isAnswered && <Badge tone="success">Выбран ответ</Badge>}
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
                        const isChecked = (answers[q.id] || [])[0] === opt.id;
                        return (
                          <label
                            key={opt.id}
                            className={cn(
                              "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-3 text-sm transition-colors select-none",
                              isChecked
                                ? "border-primary bg-muted font-medium text-foreground"
                                : "border-border bg-bg text-foreground hover:bg-surface-hover",
                              areInputsLocked && "cursor-not-allowed opacity-60",
                            )}
                          >
                            <input
                              type="radio"
                              name={`question-${q.id}`}
                              value={opt.id}
                              disabled={areInputsLocked}
                              checked={isChecked}
                              onChange={() => handleAnswerChange(q.id, opt.id, "RADIO")}
                              className="h-4 w-4 shrink-0 accent-primary"
                            />
                            <span className="min-w-0 flex-1 break-words leading-snug">{opt.text}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {q.type === "CHECKBOX" && (
                    <div className="grid gap-2.5">
                      {q.options.map((opt) => {
                        const isChecked = (answers[q.id] || []).includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={cn(
                              "flex min-h-[48px] cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-3 text-sm transition-colors select-none",
                              isChecked
                                ? "border-primary bg-muted font-medium text-foreground"
                                : "border-border bg-bg text-foreground hover:bg-surface-hover",
                              areInputsLocked && "cursor-not-allowed opacity-60",
                            )}
                          >
                            <input
                              type="checkbox"
                              value={opt.id}
                              disabled={areInputsLocked}
                              checked={isChecked}
                              onChange={() => handleAnswerChange(q.id, opt.id, "CHECKBOX")}
                              className="h-4 w-4 shrink-0 accent-primary"
                            />
                            <span className="min-w-0 flex-1 break-words leading-snug">{opt.text}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {q.type === "SEQUENCE" && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted-foreground sm:text-sm">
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
                                "flex min-h-[48px] items-center justify-between gap-2.5 rounded-sm border px-3 py-2",
                                isAnswered
                                  ? "border-primary bg-muted"
                                  : "border-border bg-bg",
                              )}
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-xs font-bold text-foreground tabular-nums">
                                  {itemIndex + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span className="block break-words text-sm font-medium text-foreground">
                                    {opt.text}
                                  </span>
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    Исходный №{optIndex + 1}
                                  </span>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={areInputsLocked || itemIndex === 0}
                                  aria-label={`Переместить «${opt.text}» выше`}
                                  onClick={() => handleSequenceMove(q, itemIndex, itemIndex - 1)}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
                                >
                                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={areInputsLocked || itemIndex === orderedIds.length - 1}
                                  aria-label={`Переместить «${opt.text}» ниже`}
                                  onClick={() => handleSequenceMove(q, itemIndex, itemIndex + 1)}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
                                >
                                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {!isAnswered && q.options.length > 0 && (
                        <div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={areInputsLocked}
                            onClick={() => applySequenceOrder(q, orderedIds)}
                          >
                            Зафиксировать текущий порядок
                          </Button>
                        </div>
                      )}

                      <Input
                        label="Или введите порядок номерами (например: 1, 3, 2, 4)"
                        placeholder="Например: 1, 3, 2, 4"
                        disabled={areInputsLocked}
                        value={sequenceInputs[q.id] || ""}
                        onChange={(e) => handleSequenceInputChange(q.id, e.target.value, q.options)}
                      />
                    </div>
                  )}

                  {q.type === "TEXT" && (
                    <div className="space-y-1.5">
                      <label className="ui-field w-full">
                        <span className="ui-field__label">Ваш ответ</span>
                        <textarea
                          className="ui-input min-h-[120px] resize-y"
                          rows={5}
                          maxLength={MAX_TEXT_ANSWER_LENGTH}
                          disabled={areInputsLocked}
                          placeholder="Введите развёрнутый ответ..."
                          value={answers[q.id]?.[0] ?? ""}
                          onChange={(e) => handleTextAnswerChange(q.id, e.target.value)}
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

          {questions.length === 0 ? (
            <Card>
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  В этом тесте пока нет вопросов. Обратитесь к преподавателю или вернитесь к списку тестов.
                </p>
                <div>
                  <Button
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => navigate("/participant/test")}
                  >
                    Вернуться к списку тестов
                  </Button>
                </div>
              </div>
            </Card>
          ) : (
            <div className="flex justify-end pt-2">
              <Button
                className="w-full sm:w-auto"
                onClick={() => {
                  if (isTimeExpired) {
                    void handleSubmit(false);
                  } else {
                    setIsSubmitConfirmOpen(true);
                  }
                }}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Отправка..." : isTimeExpired ? "Повторить отправку" : "Завершить тест"}
              </Button>
            </div>
          )}

          <ConfirmModal
            isOpen={isSubmitConfirmOpen}
            title="Завершить тест?"
            variant={unansweredCount > 0 ? "warning" : "primary"}
            confirmLabel="Завершить и отправить"
            cancelLabel="Вернуться к вопросам"
            isLoading={isSubmitting}
            description={
              <div className="space-y-2">
                <p>
                  Отвечено на{" "}
                  <strong className="text-foreground tabular-nums">
                    {answeredCount} из {questions.length}
                  </strong>{" "}
                  вопросов.
                </p>
                {unansweredCount > 0 && (
                  <p className="font-semibold text-warning tabular-nums">
                    Неотвеченных вопросов: {unansweredCount}.
                  </p>
                )}
                <p>После отправки изменить ответы будет невозможно.</p>
              </div>
            }
            onCancel={() => {
              if (!isSubmitting) {
                setIsSubmitConfirmOpen(false);
              }
            }}
            onConfirm={async () => {
              const ok = await handleSubmit(false);
              if (ok && isMountedRef.current) {
                setIsSubmitConfirmOpen(false);
              }
            }}
          />
        </div>
      )}
    </div>
  );
};
