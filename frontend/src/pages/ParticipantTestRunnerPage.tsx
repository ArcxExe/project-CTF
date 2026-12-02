import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { quizDraftKey } from "@/shared/lib/quizDrafts";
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

export const ParticipantTestRunnerPage = () => {
  const { testId } = useParams();
  const navigate = useNavigate();
  const { push } = useToastStore();
  const currentUserId = useAuthStore((state) => state.currentUser?.id ?? null);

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
  const [sequenceInputs, setSequenceInputs] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [timerAnchor, setTimerAnchor] = useState<TimerAnchor | null>(null);

  useEffect(() => {
    if (!testId) return;
    let cancelled = false;
    isHydratedRef.current = false;
    setAttempt(null);
    setQuestions([]);
    setAnswers({});
    setSequenceInputs({});
    setTimerAnchor(null);
    setTimeLeft(null);

    const loadData = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [publishedTests, existingAttempts] = await Promise.all([
          testsApi.getPublished(),
          testsApi.getAttempts().catch(() => [] as QuizAttempt[]),
        ]);
        if (cancelled) return;

        const currentTest = publishedTests.find(t => t.id === testId);
        if (!currentTest) throw new Error("Тест не найден или ещё не опубликован");
        setTest(currentTest);

        const completedAttempt = existingAttempts.find(
          a => a.quizId === testId && a.status === "COMPLETED",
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

        // Hydrate saved answers from localStorage BEFORE activating attempt/timer/persistence effects
        let hydratedAnswers: Record<string, string[]> = {};
        const hydratedInputs: Record<string, string> = {};
        const savedAnswers = currentUserId
          ? localStorage.getItem(quizDraftKey(currentUserId, newAttempt.id))
          : null;
        if (savedAnswers) {
          try {
            const parsed = JSON.parse(savedAnswers) as Record<string, string[]>;
            if (parsed && typeof parsed === "object") {
              hydratedAnswers = parsed;
              loadedQuestions.forEach(q => {
                if (q.type === "SEQUENCE") {
                  const ans = parsed[q.id] || [];
                  const indices = ans.map((id: string) => {
                    const idx = q.options.findIndex(opt => opt.id === id);
                    return idx !== -1 ? String(idx + 1) : "";
                  }).filter(Boolean);
                  hydratedInputs[q.id] = indices.join(", ");
                }
              });
            }
          } catch (e) {
            console.error("Failed to parse saved answers", e);
          }
        }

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
  }, [testId, push, currentUserId]);

  const handleSubmit = useCallback(async (isAuto = false, overrideAnswers?: Record<string, string[]>) => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt || currentAttempt.status === "COMPLETED" || isSubmittingRef.current || !testId) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const payloadAnswers = overrideAnswers ?? answersRef.current;
      const result = await testsApi.submitAnswers(testId, payloadAnswers);
      setAttempt(result);
      if (currentUserId) {
        localStorage.removeItem(quizDraftKey(currentUserId, currentAttempt.id));
      }
      push({
        title: `Ответы ${isAuto ? 'автоматически отправлены' : 'сохранены'}!`,
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка при отправке ответов",
        variant: "error",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [testId, push, currentUserId]);

  const handleAutoSubmitRef = useRef<() => Promise<void>>(async () => {});
  handleAutoSubmitRef.current = async () => {
    await handleSubmit(true, answersRef.current);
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
          void handleAutoSubmitRef.current();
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

  // Save answers to local storage only after hydration completes
  useEffect(() => {
    if (isHydratedRef.current && attempt && attempt.status === "IN_PROGRESS" && testId && currentUserId) {
      localStorage.setItem(quizDraftKey(currentUserId, attempt.id), JSON.stringify(answers));
    }
  }, [answers, attempt, testId, currentUserId]);

  const handleAnswerChange = (questionId: string, value: string, type: "RADIO" | "CHECKBOX" | "SEQUENCE") => {
    setAnswers(prev => {
      let newAnswers;
      if (type === "RADIO") {
        newAnswers = { ...prev, [questionId]: [value] };
      } else if (type === "CHECKBOX") {
        const current = prev[questionId] || [];
        const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
        newAnswers = { ...prev, [questionId]: next };
      } else {
        newAnswers = prev;
      }
      return newAnswers;
    });
  };
  const handleSequenceInputChange = (questionId: string, text: string, options: any[]) => {
    setSequenceInputs(prev => ({ ...prev, [questionId]: text }));

    const tokens = text.split(/[\s,]+/).filter(Boolean);
    const selectedIds: string[] = [];
    tokens.forEach(token => {
      const num = parseInt(token, 10);
      if (!isNaN(num) && num >= 1 && num <= options.length) {
        const opt = options[num - 1];
        if (opt && !selectedIds.includes(opt.id)) {
          selectedIds.push(opt.id);
        }
      }
    });

    setAnswers(prev => ({ ...prev, [questionId]: selectedIds }));
  };

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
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

  const isTimerDanger = timeLeft !== null && timeLeft <= 60000; // < 1 min

  return (
    <div className="page-stack">
      <div className="test-runner-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <PageHeader title={test.title} subtitle={test.description} />
        {attempt?.status === "IN_PROGRESS" && timeLeft !== null && (
          <div className={`test-timer ${isTimerDanger ? 'danger pulse' : ''}`} style={{ fontSize: '1.5rem', fontWeight: 'bold', color: isTimerDanger ? 'red' : 'inherit' }}>
            Осталось: {formatTime(timeLeft)}
          </div>
        )}
      </div>

      {attempt?.status === "COMPLETED" ? (
        <Card>
          <div className="page-stack">
            <h2>Тест завершен</h2>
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
          {questions.map((q, index) => (
            <Card key={q.id}>
              <div className="page-stack">
                <h3>{index + 1}. {q.text}</h3>
                <span className="muted">{q.points} баллов</span>

                {q.type === "RADIO" && (
                  <div className="test-options" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {q.options.map(opt => (
                      <label key={opt.id} className="test-option-label" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="radio"
                          name={`question-${q.id}`}
                          value={opt.id}
                          checked={(answers[q.id] || [])[0] === opt.id}
                          onChange={() => handleAnswerChange(q.id, opt.id, "RADIO")}
                        />
                        {opt.text}
                      </label>
                    ))}
                  </div>
                )}

                {q.type === "CHECKBOX" && (
                  <div className="test-options" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {q.options.map(opt => (
                      <label key={opt.id} className="test-option-label" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="checkbox"
                          value={opt.id}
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
                      style={{ padding: '0.5rem', width: '100%', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}
                      placeholder="Например: 1, 3, 2, 4" 
                      value={sequenceInputs[q.id] || ""}
                      onChange={(e) => handleSequenceInputChange(q.id, e.target.value, q.options)} 
                    />
                    <ol style={{ paddingLeft: "1.5rem", marginTop: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {q.options.map((opt) => (
                        <li key={opt.id} style={{ color: 'var(--text-secondary)' }}>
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
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <Button onClick={() => void handleSubmit(false)} disabled={isSubmitting}>
                {isSubmitting ? "Отправка..." : "Завершить тест"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
