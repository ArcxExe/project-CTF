import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { QUIZ_DRAFT_STORAGE_PREFIX } from "@/shared/api/client";
import { stripMarkdown } from "@/shared/lib/markdown";
import { testsApi, computeInitialRemainingMs } from "@/shared/api/services/tests";
import type { QuizQuestion, QuizAttempt, CtfTest } from "@/shared/api/services/tests";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import "./pages.css";

interface TimerAnchor {
  attemptId: string;
  initialRemainingMs: number;
  anchoredAtPerfMs: number;
}

const AUTO_SUBMIT_RETRY_INTERVAL_MS = 4000;
const MAX_AUTO_SUBMIT_RETRIES = 20;
const DRAFT_SAVE_DEBOUNCE_MS = 600;

const buildDraftStorageKey = (userId: string | undefined, attemptId: string | undefined): string | null => {
  if (!userId || !attemptId) {
    return null;
  }
  return `${QUIZ_DRAFT_STORAGE_PREFIX}${userId}_${attemptId}`;
};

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
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const answersRef = useRef<Record<string, string[]>>(answers);
  answersRef.current = answers;
  const attemptRef = useRef<QuizAttempt | null>(attempt);
  attemptRef.current = attempt;
  const isSubmittingRef = useRef(false);
  const isHydratedRef = useRef(false);
  const autoSubmittedAttemptIdRef = useRef<string | null>(null);
  const autoSubmitRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmitRetriesRef = useRef(0);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRetryingAutoSubmit, setIsRetryingAutoSubmit] = useState(false);
  const [sequenceInputs, setSequenceInputs] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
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
    return () => {
      clearAutoSubmitRetryTimer();
      if (draftSaveTimerRef.current !== null) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [clearAutoSubmitRetryTimer]);

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    isHydratedRef.current = false;
    autoSubmittedAttemptIdRef.current = null;
    autoSubmitRetriesRef.current = 0;
    clearAutoSubmitRetryTimer();
    setAttempt(null);
    setQuestions([]);
    setAnswers({});
    setSequenceInputs({});
    setTimerAnchor(null);
    setTimeLeft(null);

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

        const completedAttempt = existingAttempts.find(
          (a) => a.quizId === testId && a.status === "COMPLETED",
        );
        if (completedAttempt) {
          setAttempt(completedAttempt);
          return;
        }

        const newAttempt = await testsApi.startQuiz(testId);
        const attemptReceivedAtPerfMs = performance.now();
        if (cancelled) return;

        if (newAttempt.status === "COMPLETED") {
          setAttempt(newAttempt);
          return;
        }

        const loadedQuestions = await testsApi.getQuestions(testId);
        if (cancelled) return;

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
        isHydratedRef.current = true;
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
  }, [testId, currentUserId, push, clearAutoSubmitRetryTimer]);

  const handleSubmit = useCallback(
    async (
      isAuto = false,
      overrideAnswers?: Record<string, string[]>,
      suppressErrorToast = false,
    ): Promise<boolean> => {
      const currentAttempt = attemptRef.current;
      if (!currentAttempt || currentAttempt.status === "COMPLETED" || isSubmittingRef.current || !testId) {
        return Boolean(currentAttempt?.status === "COMPLETED");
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
    if (!activeAttempt || activeAttempt.status === "COMPLETED") {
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
      if (!latestAttempt || latestAttempt.status === "COMPLETED") {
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

  // Monotonic server-synced timer effect (decoupled from submit callbacks to prevent retry loops)
  useEffect(() => {
    if (!attempt || attempt.status === "COMPLETED" || !timerAnchor || timerAnchor.attemptId !== attempt.id) {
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

  // Save answers to user+attempt scoped localStorage AND debounce server draft sync while timer is active
  useEffect(() => {
    if (!isHydratedRef.current || !attempt || attempt.status !== "IN_PROGRESS" || !testId || isTimeExpired) {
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

    if (draftSaveTimerRef.current !== null) {
      clearTimeout(draftSaveTimerRef.current);
    }
    draftSaveTimerRef.current = setTimeout(() => {
      if (attemptRef.current?.status === "IN_PROGRESS" && !isSubmittingRef.current) {
        void testsApi.saveDraft(testId, answersRef.current).catch(() => {
          // Transient network failures are handled by localStorage + next autosave/submit
        });
      }
    }, DRAFT_SAVE_DEBOUNCE_MS);

    return () => {
      if (draftSaveTimerRef.current !== null) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [answers, attempt, testId, currentUserId, isTimeExpired]);

  const areInputsLocked = isSubmitting || isTimeExpired;

  const handleAnswerChange = (questionId: string, value: string, type: "RADIO" | "CHECKBOX" | "SEQUENCE") => {
    if (areInputsLocked) return;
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

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (isLoading) return <Loader label="Подготовка теста..." />;
  if (loadError) {
    return (
      <div className="page-stack">
        <PageHeader title={test?.title ?? "Не удалось открыть тест"} />
        <Card>
          <div className="page-stack">
            <p style={{ color: "var(--danger)", fontWeight: 600, margin: 0 }}>{loadError}</p>
            <p className="muted" style={{ margin: 0 }}>
              Проверьте статус вашей учётной записи в профиле или выберите другой доступный тест.
            </p>
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              <Button onClick={() => navigate("/participant/test")}>К списку тестов</Button>
              <Button variant="secondary" onClick={() => navigate("/participant/competition")}>
                К соревнованию
              </Button>
              <Button variant="ghost" onClick={() => navigate("/participant/profile")}>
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

  return (
    <div className="page-stack">
      <div className="test-runner-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <PageHeader title={test.title} subtitle={test.description ? stripMarkdown(test.description) : undefined} />
        {attempt?.status === "IN_PROGRESS" && timeLeft !== null && (
          <div
            className={`test-timer ${isTimerDanger ? "danger pulse" : ""}`}
            style={{ fontSize: "1.5rem", fontWeight: "bold", color: isTimerDanger ? "red" : "inherit" }}
          >
            Осталось: {formatTime(timeLeft)}
          </div>
        )}
      </div>

      {attempt?.status === "COMPLETED" ? (
        <Card>
          <div className="page-stack">
            <h2>Тест завершен</h2>
            {attempt.autoClosedByTimeout && (
              <p style={{ color: "var(--warning, #d97706)", fontWeight: 600, margin: 0 }}>
                Попытка была закрыта автоматически по истечении лимита времени.
              </p>
            )}
            <p>
              Ваш результат:{" "}
              <strong>
                {attempt?.score}
                {(() => {
                  const maxScore =
                    test.maxScore > 0
                      ? test.maxScore
                      : questions.reduce((acc, q) => acc + (q.points || 0), 0);
                  if (maxScore > 0) {
                    const pct = Math.min(100, Math.round(((attempt?.score ?? 0) / maxScore) * 1000) / 10);
                    return ` из ${maxScore} баллов (${pct}%)`;
                  }
                  return " баллов";
                })()}
              </strong>
            </p>
            <Button onClick={() => navigate("/participant/test")}>Вернуться к списку тестов</Button>
          </div>
        </Card>
      ) : (
        <div className="page-stack">
          {isTimeExpired && (
            <Card>
              <p style={{ margin: 0, fontWeight: 600, color: "var(--danger)" }}>
                {isRetryingAutoSubmit
                  ? "Время вышло — редактирование ответов заблокировано. Сбой сети, повторяем автоматическую отправку..."
                  : "Время вышло — редактирование ответов заблокировано, отправляем зафиксированные ответы..."}
              </p>
            </Card>
          )}

          {questions.map((q, index) => (
            <Card key={q.id}>
              <div className="page-stack">
                <h3>
                  {index + 1}. {q.text}
                </h3>
                <span className="muted">{q.points} баллов</span>

                {q.type === "RADIO" && (
                  <div className="test-options" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {q.options.map((opt) => (
                      <label
                        key={opt.id}
                        className="test-option-label"
                        style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
                      >
                        <input
                          type="radio"
                          name={`question-${q.id}`}
                          value={opt.id}
                          disabled={areInputsLocked}
                          checked={(answers[q.id] || [])[0] === opt.id}
                          onChange={() => handleAnswerChange(q.id, opt.id, "RADIO")}
                        />
                        {opt.text}
                      </label>
                    ))}
                  </div>
                )}

                {q.type === "CHECKBOX" && (
                  <div className="test-options" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    {q.options.map((opt) => (
                      <label
                        key={opt.id}
                        className="test-option-label"
                        style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
                      >
                        <input
                          type="checkbox"
                          value={opt.id}
                          disabled={areInputsLocked}
                          checked={(answers[q.id] || []).includes(opt.id)}
                          onChange={() => handleAnswerChange(q.id, opt.id, "CHECKBOX")}
                        />
                        {opt.text}
                      </label>
                    ))}
                  </div>
                )}

                {q.type === "SEQUENCE" && (
                  <div className="test-options">
                    <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.5rem" }}>
                      Введите порядок элементов (номера через запятую или пробел, например: 1,3,2,4).
                    </p>
                    <input
                      style={{
                        padding: "0.5rem",
                        width: "100%",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--border)",
                      }}
                      placeholder="Например: 1, 3, 2, 4"
                      disabled={areInputsLocked}
                      value={sequenceInputs[q.id] || ""}
                      onChange={(e) => handleSequenceInputChange(q.id, e.target.value, q.options)}
                    />
                    <ol
                      style={{
                        paddingLeft: "1.5rem",
                        marginTop: "0.8rem",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.4rem",
                      }}
                    >
                      {q.options.map((opt) => (
                        <li key={opt.id} style={{ color: "var(--text-secondary)" }}>
                          {opt.text}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </Card>
          ))}

          {questions.length === 0 ? (
            <Card>
              <div className="page-stack">
                <p className="muted" style={{ margin: 0 }}>
                  В этом тесте пока нет вопросов. Обратитесь к преподавателю или вернитесь к списку тестов.
                </p>
                <div>
                  <Button variant="secondary" onClick={() => navigate("/participant/test")}>
                    Вернуться к списку тестов
                  </Button>
                </div>
              </div>
            </Card>
          ) : (
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "1rem" }}>
              <Button onClick={() => void handleSubmit(false)} disabled={isSubmitting}>
                {isSubmitting ? "Отправка..." : isTimeExpired ? "Повторить отправку" : "Завершить тест"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
