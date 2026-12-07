import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Shield } from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
import { apiRequest, authTokenStorage, connectSseStream } from "@/shared/api/client";
import { attemptsApi } from "@/shared/api/services/attempts";
import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";
import { challengesApi } from "@/shared/api/services/challenges";
import type { Challenge } from "@/shared/api/services/challenges";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import type { LeaderboardRow } from "@/shared/api/services/leaderboard";
import { promoCodesApi } from "@/shared/api/services/promoCodes";
import { testsApi } from "@/shared/api/services/tests";
import type { CtfTest, QuizAttempt } from "@/shared/api/services/tests";
import { competitionsApi, getCompetitionWindowState } from "@/shared/api/services/competitions";
import type { Competition } from "@/shared/types/competition";
import { scoreAdjustmentsApi } from "@/shared/api/services/scoreAdjustments";
import type { ScoreAdjustmentResponse } from "@/shared/api/services/scoreAdjustments";
import { labScoresApi } from "@/shared/api/services/labScores";
import type { LabScore } from "@/shared/api/services/labScores";
import { groupsApi } from "@/shared/api/services/groups";
import type { Group } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { GradebookView } from "@/features/gradebook/GradebookView";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import "./pages.css";

const PARTICIPANT_STUDENT_STATUS_LABELS: Record<string, string> = {
  active: "Активен",
  pending_binding_verification: "Ожидает подтверждения",
  blocked: "Заблокирован",
  disqualified: "Дисквалифицирован",
};

const formatParticipantStatus = (status?: string) =>
  (status ? PARTICIPANT_STUDENT_STATUS_LABELS[status.toLowerCase()] : undefined) || status || "—";

const USERNAME_CLIENT_PATTERN = /^[a-zA-Z0-9_.-]{3,50}$/;

export const RegisterPage = () => {
  const { push } = useToastStore();
  const { currentUser, isAuthenticated, register, isLoading, isSessionHydrated, restoreSession } =
    useAuthStore();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [password, setPassword] = useState("");
  const hasStoredToken = Boolean(authTokenStorage.get());

  useEffect(() => {
    if (!isSessionHydrated && hasStoredToken) {
      void restoreSession();
    }
  }, [hasStoredToken, isSessionHydrated, restoreSession]);

  if (!isSessionHydrated && hasStoredToken) {
    return <Loader label="Проверяем сессию..." />;
  }

  if (currentUser && isAuthenticated) {
    const target = currentUser.role === "admin" ? "/admin/dashboard" : "/participant/profile";
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const trimmedUsername = username.trim();
    if (trimmedUsername && !USERNAME_CLIENT_PATTERN.test(trimmedUsername)) {
      push({
        title:
          "Имя пользователя должно содержать от 3 до 50 символов: латинские буквы, цифры, '.', '_', '-' (без символа @)",
        variant: "error",
      });
      return;
    }

    if (password.length < 8 || password.length > 72) {
      push({
        title: "Длина пароля должна быть от 8 до 72 символов",
        variant: "error",
      });
      return;
    }

    try {
      await register({
        username: trimmedUsername || undefined,
        email: email.trim(),
        password,
        studentCode: studentCode.trim(),
      });
      push({
        title:
          "Регистрация выполнена. Привязка учётной записи ожидает подтверждения преподавателем — статус доступен в профиле.",
        variant: "info",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось зарегистрироваться",
        variant: "error",
      });
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-8 sm:px-6">
      <div className="w-full max-w-[460px]">
        <Card className="p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary text-white">
                <Shield className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold text-foreground">CTF Platform</span>
            </div>
            <ThemeToggle compact />
          </div>

          <div className="mt-5">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Регистрация участника
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Создание учебной учётной записи для участия в тестах и CTF. После регистрации привязка к шифру студента
              должна быть подтверждена преподавателем.
            </p>
          </div>

          <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
            <Input
              label="Имя пользователя (логин)"
              placeholder="ivanov_21 (латиница, цифры, ., _, -)"
              maxLength={50}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
            <Input
              label="Email"
              type="email"
              maxLength={150}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Input
              label="Шифр / токен студента"
              maxLength={64}
              value={studentCode}
              onChange={(event) => setStudentCode(event.target.value)}
              required
            />
            <Input
              label="Пароль"
              type="password"
              placeholder="От 8 до 72 символов"
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <Button type="submit" fullWidth disabled={isLoading} className="mt-1">
              {isLoading ? "Регистрируем..." : "Зарегистрироваться"}
            </Button>
          </form>

          <p className="mt-5 border-t border-border pt-4 text-center text-sm text-muted-foreground">
            Уже есть аккаунт?{" "}
            <Link to="/login" className="font-semibold text-primary hover:underline">
              Войти
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
};

export const ParticipantCompetitionPage = () => {
  const { push } = useToastStore();
  const { competitionId } = useParams();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [tests, setTests] = useState<CtfTest[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void Promise.all([
      competitionsApi.getAll(),
      testsApi.getPublished()
    ])
      .then(([comps, testRows]) => {
        if (competitionId) {
          setCompetitions(comps.filter((c) => c.id === competitionId));
        } else {
          setCompetitions(comps);
        }
        setTests(testRows);
      })
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить соревнования",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push, competitionId]);

  if (isLoading) {
    return <Loader label="Загружаем соревнования..." />;
  }

  return (
    <div className="page-stack">
      <PageHeader
        title={competitions.length === 1 ? "Страница соревнования" : "Соревнования"}
        subtitle="Обзор этапов, сроков, допуска и быстрых переходов участника."
      />

      {competitions.length > 0 ? (
        <div className="page-stack">
          {competitions.map((competition) => {
            const linkedTest = tests.find(t => t.competitionId === competition.id);
            const testUrl = linkedTest ? `/participant/test/${linkedTest.id}` : "/participant/test";
            const {
              isActiveStatus: isActive,
              startDate,
              endDate,
              isNotStarted,
              isEnded,
              isWindowOpen,
            } = getCompetitionWindowState(competition);

            let windowStateLabel = "Открыто (приём решений идёт)";
            let windowStateColor = "var(--success)";
            if (!isActive) {
              windowStateLabel = "Закрыто организаторами";
              windowStateColor = "var(--text-secondary)";
            } else if (isEnded) {
              windowStateLabel = "Завершено (срок сдачи истёк)";
              windowStateColor = "var(--danger)";
            } else if (isNotStarted) {
              windowStateLabel = "Ожидает начала";
              windowStateColor = "#eab308";
            }

            return (
              <div key={competition.id} className="grid grid-2">
                <Card>
                  <div className="page-stack">
                    <div>
                      <h3>{competition.title}</h3>
                      {competition.description && <MarkdownContent content={competition.description} compact />}
                    </div>
                    <div className="info-grid">
                      <span>Старт</span>
                      <strong>{startDate ? startDate.toLocaleString("ru-RU") : "Не указан (открыто сразу)"}</strong>
                      <span>Финиш</span>
                      <strong>{endDate ? endDate.toLocaleString("ru-RU") : "Без ограничения по времени"}</strong>
                      <span>Адм. статус</span>
                      <strong>{isActive ? "Активно (опубликовано)" : "Завершено"}</strong>
                      <span>Окно сдачи</span>
                      <strong style={{ color: windowStateColor }}>{windowStateLabel}</strong>
                      <span>Связанный тест</span>
                      <strong>
                        {linkedTest
                          ? linkedTest.title
                          : "Не привязан (доступен общий список тестов)"}
                      </strong>
                    </div>
                  </div>
                </Card>

                <Card>
                  <div className="page-stack">
                    {isActive && isEnded && endDate && (
                      <div className="muted" style={{ fontSize: "0.85rem", color: "#eab308" }}>
                        Календарное окно сдачи этого соревнования завершилось ({endDate.toLocaleDateString("ru-RU")}). Задачи закрыты для отправки на странице CTF.
                      </div>
                    )}
                    <div className="action-grid">
                      {isActive ? (
                        <Link className="page-link-button" to={testUrl}>
                          {linkedTest ? "Перейти к тесту" : "Перейти к списку тестов"}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="page-link-button"
                          disabled
                          style={{ opacity: 0.5, cursor: "not-allowed" }}
                        >
                          Перейти к тесту
                        </button>
                      )}
                      {isActive ? (
                        <Link className="page-link-button" to="/participant/ctf">
                          {isWindowOpen ? "Открыть CTF" : "Открыть CTF (окно закрыто)"}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="page-link-button"
                          disabled
                          style={{ opacity: 0.5, cursor: "not-allowed" }}
                        >
                          Открыть CTF
                        </button>
                      )}
                      <Link className="page-link-button" to="/participant/rating">
                        Смотреть рейтинг
                      </Link>
                      <Link className="page-link-button" to="/participant/promo-code">
                        Ввести промокод
                      </Link>
                    </div>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <p className="muted">Нет доступных соревнований.</p>
        </Card>
      )}
    </div>
  );
};

export const ParticipantTestPage = () => {
  const { push } = useToastStore();
  const navigate = useNavigate();
  const [tests, setTests] = useState<CtfTest[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void Promise.all([
      testsApi.getPublished(),
      testsApi.getAttempts()
    ])
      .then(([testRows, attemptRows]) => {
        setTests(testRows);
        setAttempts(attemptRows);
      })
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить тесты",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  if (isLoading) {
    return <Loader label="Загружаем тесты..." />;
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Тесты"
        subtitle="Список доступных тестов и контрольных точек (КТ) для прохождения."
        actions={<Badge tone="info">{tests.length} тестов</Badge>}
      />

      {tests.length > 0 ? (
        <div className="grid">
          {tests.map((test) => {
            const attempt = attempts.find(a => a.quizId === test.id);
            const isCompleted = attempt?.status === "COMPLETED";
            const isInProgress = attempt?.status === "IN_PROGRESS";

            let btnText = "Начать тест";
            if (isCompleted) btnText = "Тест пройден";
            else if (isInProgress) btnText = "Продолжить тест";

            return (
              <Card key={test.id}>
                <div className="page-stack">
                  <div className="test-row">
                    <div>
                      <h3>{test.title}</h3>
                      <MarkdownContent
                        content={test.description}
                        compact
                        emptyText="Описание теста не указано."
                      />
                      {isCompleted && attempt && (
                        <p style={{ marginTop: "0.4rem", color: "var(--success)", fontWeight: 600 }}>
                          Статус: завершён · Ваш результат: {attempt.score} баллов
                        </p>
                      )}
                      {isInProgress && (
                        <p style={{ marginTop: "0.4rem", color: "var(--primary)", fontWeight: 600 }}>
                          Статус: попытка активна — нажмите «Продолжить тест» для возврата к вопросам
                        </p>
                      )}
                    </div>
                    <div className="entity-summary">
                      <span>{test.questionsCount} заданий</span>
                      <span>{test.timeLimitMinutes} мин</span>
                      <span>проходной балл: {test.passingScore ?? 0}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                    {isCompleted && (
                      <Button
                        variant="secondary"
                        onClick={() => navigate(`/participant/test/${test.id}`)}
                      >
                        Смотреть результат
                      </Button>
                    )}
                    <Button 
                      onClick={() => navigate(`/participant/test/${test.id}`)}
                      disabled={isCompleted}
                    >
                      {btnText}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <p className="muted">Опубликованных тестов пока нет. Создайте и опубликуйте тест в админке.</p>
        </Card>
      )}
    </div>
  );
};

export { ParticipantCtfPage } from "@/pages/ParticipantCtfPage";

export const ParticipantTaskPage = () => {
  const { taskId } = useParams();
  const { push } = useToastStore();
  const [task, setTask] = useState<Challenge | null>(null);
  const [history, setHistory] = useState<AttemptHistoryEntry[]>([]);
  const [flag, setFlag] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentTaskRef = useRef<Challenge | null>(null);
  currentTaskRef.current = task;

  useEffect(() => {
    if (!taskId) {
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setTask(null);
    setHistory([]);
    setFlag("");
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    void Promise.all([challengesApi.getById(taskId), attemptsApi.getHistory(taskId)])
      .then(([challenge, attemptHistory]) => {
        if (cancelled) return;
        setTask(challenge);
        setHistory(attemptHistory);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить задание",
          variant: "error",
        });
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    // Listen for FIRST_BLOOD on lightweight events-only SSE channel
    const closeSse = connectSseStream("/api/leaderboard/events", {
      events: {
        FIRST_BLOOD: (event) => {
          if (cancelled) return;
          try {
            const data = JSON.parse(event.data);
            const latest = currentTaskRef.current;
            const matchesCurrent = Boolean(
              latest &&
                (data.challengeId
                  ? latest.id === data.challengeId
                  : latest.title === data.challengeTitle)
            );
            push({
              title: matchesCurrent
                ? latest?.isFirstBloodOnly
                  ? `Участник ${data.username} получил First Blood по задаче «${data.challengeTitle}»! Задание «First Blood Only» закрыто для дальнейших решений.`
                  : `Участник ${data.username} получил First Blood по задаче «${data.challengeTitle}»! Вы всё ещё можете сдать решение.`
                : `Участник ${data.username} получил First Blood по задаче «${data.challengeTitle}»!`,
              variant: "info",
            });

            if (matchesCurrent) {
              setTask((current) =>
                current &&
                (data.challengeId
                  ? current.id === data.challengeId
                  : current.title === data.challengeTitle)
                  ? {
                      ...current,
                      firstBloodTaken: true,
                      solvedCount: Math.max(1, current.solvedCount ?? 0),
                    }
                  : current
              );
            }
          } catch (err) {
            console.error("Failed to parse FIRST_BLOOD event", err);
          }
        },
      },
    });

    return () => {
      cancelled = true;
      closeSse();
    };
  }, [push, taskId]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!task) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await challengesApi.submitFlag(task.id, flag);
      const isCorrect = Boolean(response.correct ?? response.isCorrect);
      const toastTitle =
        isCorrect && response.pointsAdded > 0 && !response.message.includes(String(response.pointsAdded))
          ? `${response.message} (+${response.pointsAdded} баллов)`
          : response.message || (isCorrect ? `Флаг принят! Начислено баллов: ${response.pointsAdded}` : "Неверный флаг");
      push({
        title: toastTitle,
        variant: isCorrect ? "success" : "error",
      });
      const attemptHistory = await attemptsApi.getHistory(task.id);
      setHistory(attemptHistory);
      if (isCorrect) {
        setTask((current) =>
          current
            ? {
                ...current,
                firstBloodTaken: true,
                solvedCount: Math.max(1, (current.solvedCount ?? 0) + 1),
              }
            : current
        );
      }
      setFlag("");
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось отправить флаг",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (event: FormEvent) => {
    event.preventDefault();

    if (!task || !selectedFile) {
      push({ title: "Выберите файл для отправки (.pdf, .zip, .txt)", variant: "error" });
      return;
    }

    const lowerName = selectedFile.name.toLowerCase();
    if (!lowerName.endsWith(".pdf") && !lowerName.endsWith(".zip") && !lowerName.endsWith(".txt")) {
      push({ title: "Допустимые форматы файлов: .pdf, .zip, .txt", variant: "error" });
      return;
    }

    setIsUploadingFile(true);
    try {
      const submitFileFn = (challengesApi as any).submitFile ?? (attemptsApi as any).submitFile;
      let response: any;
      if (typeof submitFileFn === "function") {
        response = await submitFileFn(task.id, selectedFile);
      } else {
        const formData = new FormData();
        formData.append("file", selectedFile);
        response = await apiRequest<any>(`/api/challenges/${task.id}/submit-file`, {
          method: "POST",
          body: formData,
        });
      }
      push({
        title: response?.message || "Файл успешно отправлен на проверку",
        variant: "success",
      });
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      const attemptHistory = await attemptsApi.getHistory(task.id);
      setHistory(attemptHistory);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить файл",
        variant: "error",
      });
    } finally {
      setIsUploadingFile(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем задание..." />;
  }

  if (!task) {
    return <Navigate to="/participant/ctf" replace />;
  }

  const isFileUploadTask = (task as any).taskType === "FILE_UPLOAD";
  const isSolvedByMe = history.some((item) => Boolean(item.correct ?? (item as any).isCorrect));
  const isFirstBloodLocked = Boolean(task.isFirstBloodOnly && task.firstBloodTaken && !isSolvedByMe);

  return (
    <div className="page-stack">
      <PageHeader
        title="Карточка задания"
        subtitle="Описание, метаданные, вложения, подсказки и отправка флага."
        actions={
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
            {isSolvedByMe && <Badge tone="success">✓ Решено</Badge>}
            {isFirstBloodLocked && <Badge tone="danger">🔒 First Blood занят</Badge>}
            {task.isFirstBloodOnly && !task.firstBloodTaken && !isSolvedByMe && (
              <Badge tone="warning">First Blood Only</Badge>
            )}
            {!task.isFirstBloodOnly && task.firstBloodTaken && !isSolvedByMe && (
              <Badge tone="neutral">First Blood взят</Badge>
            )}
            <Badge tone="info">{task.difficulty}</Badge>
          </div>
        }
      />

      {isFirstBloodLocked && (
        <div
          role="alert"
          style={{
            padding: "0.85rem 1.1rem",
            borderRadius: "var(--radius-md, 10px)",
            background: "rgba(239, 68, 68, 0.14)",
            border: "1px solid rgba(239, 68, 68, 0.45)",
            color: "#f87171",
          }}
        >
          <strong>Задание «First Blood Only» уже решено другим участником.</strong> Отправка решений по этой задаче
          закрыта.
        </div>
      )}

      <div className="grid task-detail-grid">
        <Card>
          <div className="page-stack">
            <div className="task-card__head">
              <Badge tone="neutral">{task.category}</Badge>
              <strong>{task.points} pts</strong>
            </div>
            <div>
              <h2>{task.title}</h2>
              <div style={{ marginTop: "0.75rem" }}>
                <MarkdownContent content={task.description} emptyText="Описание задания отсутствует." />
              </div>
            </div>
            <div className="hint-box">
              <strong>Материалы</strong>
              {task.attachments && task.attachments.length > 0 ? (
                <ul className="page-list">
                  {task.attachments.map((att, idx) => (
                    <li key={idx}>
                      {/^https?:\/\//i.test(att) || att.startsWith("/") ? (
                        <a href={att} target="_blank" rel="noopener noreferrer">
                          {att}
                        </a>
                      ) : (
                        <span>{att}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <span>Дополнительные файлы не прикреплены.</span>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <div className="page-stack">
            {!isFileUploadTask && (
              <form className="page-stack" onSubmit={handleSubmit}>
                <Input
                  label="Флаг"
                  placeholder="CTF{...}"
                  value={flag}
                  disabled={isFirstBloodLocked}
                  onChange={(event) => setFlag(event.target.value)}
                />
                <Button type="submit" disabled={isSubmitting || isFirstBloodLocked}>
                  {isSubmitting ? "Отправляем..." : "Отправить флаг"}
                </Button>
              </form>
            )}

            <form
              className="page-stack"
              onSubmit={handleFileUpload}
              style={!isFileUploadTask ? { borderTop: "1px solid var(--border)", paddingTop: "1rem" } : undefined}
            >
              <label className="ui-field">
                <span className="ui-field__label">Загрузить файл решения (.pdf, .zip, .txt)</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.zip,.txt"
                  className="ui-input"
                  disabled={isFirstBloodLocked}
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <Button
                type="submit"
                variant={isFileUploadTask ? "primary" : "secondary"}
                disabled={isUploadingFile || !selectedFile || isFirstBloodLocked}
              >
                {isUploadingFile ? "Загружаем..." : "Отправить файл"}
              </Button>
            </form>

            <div className="hint-box">
              <strong>История попыток</strong>
              {history.length > 0 ? (
                <ul className="page-list">
                  {history.map((item) => {
                    const isItemCorrect = Boolean(item.correct ?? (item as any).isCorrect);
                    return (
                      <li key={item.attemptId}>
                        {new Date(item.submittedAt).toLocaleString("ru-RU")} -{" "}
                        {isItemCorrect ? `верно (+${item.earnedPoints ?? 0})` : "неверно"}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <span>Попыток пока нет.</span>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};

export const ParticipantRatingPage = () => {
  const { push } = useToastStore();
  const { currentUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState<"gradebook" | "ctf">("gradebook");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [adjustments, setAdjustments] = useState<ScoreAdjustmentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [leaderboardHidden, setLeaderboardHidden] = useState(false);
  const [competitionChecked, setCompetitionChecked] = useState(false);

  useEffect(() => {
    void competitionsApi.getAll()
      .then((comps) => {
        const now = new Date();
        const active = comps.find((comp) => getCompetitionWindowState(comp, now).isWindowOpen) || comps[0];

        if (active?.leaderboardHidden) {
          setLeaderboardHidden(true);
        }
      })
      .catch((err) => {
        console.error("Failed to load competitions", err);
      })
      .finally(() => {
        setCompetitionChecked(true);
      });

    void scoreAdjustmentsApi.getAll()
      .then(setAdjustments)
      .catch((err) => console.error("Failed to load score adjustments", err));
  }, []);

  useEffect(() => {
    if (activeTab !== "ctf" || !competitionChecked || leaderboardHidden) {
      if (leaderboardHidden) {
        setIsLoading(false);
      }
      return;
    }

    setIsLoading(true);

    const parseAndSetRows = (data: string) => {
      try {
        const raw = JSON.parse(data);
        const newRows = raw.map((entry: any, index: number) => ({
          place: index + 1,
          participant: entry.username || entry.participant,
          group: entry.groupName ?? "Без группы",
          score: entry.ctfScore ?? entry.score ?? entry.totalScore ?? 0,
          solved: entry.solvedCount ?? 0,
          lPercent: entry.lPercent ?? entry.v1 ?? 0,
          kPercent: entry.kPercent ?? 0,
          cPercent: entry.cPercent ?? entry.v2 ?? 0,
          sScore: entry.sScore ?? entry.sCoefficient ?? 0,
          isEligible: entry.isEligible ?? false,
          recommendedGrade: entry.recommendedGrade,
          v1: entry.lPercent ?? entry.v1 ?? 0,
          v2: entry.cPercent ?? entry.v2 ?? 0,
          sCoefficient: entry.sScore ?? entry.sCoefficient ?? 0,
        }));
        setRows(newRows);
        setIsLoading(false);
      } catch (err) {
        console.error("Failed to parse leaderboard data", err);
      }
    };

    const closeSse = connectSseStream("/api/leaderboard/live", {
      events: {
        INIT: (event) => {
          parseAndSetRows(event.data);
        },
        UPDATE: (event) => {
          parseAndSetRows(event.data);
        },
      },
      onFallback: () => {
        void leaderboardApi
          .getAll()
          .then(setRows)
          .catch((error: unknown) => {
            push({
              title: error instanceof Error ? error.message : "Не удалось загрузить рейтинг",
              variant: "error",
            });
          })
          .finally(() => setIsLoading(false));
      },
    });

    return () => {
      closeSse();
    };
  }, [activeTab, competitionChecked, leaderboardHidden, push]);

  return (
    <div className="page-stack">
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)
        </Button>
        <Button
          variant={activeTab === "ctf" ? "primary" : "secondary"}
          onClick={() => setActiveTab("ctf")}
        >
          Табло CTF и история корректировок
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={false} />
      ) : isLoading ? (
        <Loader label="Загружаем рейтинг..." />
      ) : (
        <>
          <PageHeader
            title="Табло CTF и история корректировок"
            subtitle="Таблица результатов участников текущего соревнования и журнал начислений/списаний баллов."
          />
          {leaderboardHidden ? (
            <Card>
              <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "3rem 1.5rem",
                textAlign: "center",
              }}>
                <span style={{ fontSize: "3rem", marginBottom: "1rem" }}>❄️</span>
                <h3 style={{ fontSize: "1.5rem", marginBottom: "0.5rem" }}>Рейтинг временно заморожен организаторами</h3>
                <p className="muted">Результаты соревнования скрыты. Продолжайте решать задачи!</p>
              </div>
            </Card>
          ) : (
            <DataTable
              columns={[
                { key: "place", title: "Место" },
                { key: "participant", title: "Участник" },
                { key: "group", title: "Группа" },
                { key: "score", title: "Баллы CTF" },
                { key: "solved", title: "Решено" },
                {
                  key: "cPercent",
                  title: "CTF (C, %)",
                  render: (row: any) => `${(row.cPercent ?? row.v2 ?? 0).toFixed(2)}%`,
                },
              ]}
              rows={rows}
              rowClassName={(row) =>
                currentUser &&
                (row.participant === currentUser.username ||
                  row.participant === currentUser.email ||
                  row.participant === currentUser.fullName)
                  ? "highlighted-row"
                  : ""
              }
            />
          )}

          <div style={{ marginTop: "2.5rem" }}>
            <PageHeader
              title="История корректировок баллов"
              subtitle="Записи о ручном изменении баллов участников преподавателями."
            />
            <div style={{ marginTop: "1rem" }}>
              <DataTable
                columns={[
                  { key: "participant", title: "Участник" },
                  { key: "date", title: "Когда" },
                  { key: "reason", title: "За что" },
                  {
                    key: "amount",
                    title: "Сколько",
                    render: (row: any) => {
                      const isNegative = row.amount.startsWith("-");
                      return (
                        <span style={{ color: isNegative ? "var(--danger)" : "var(--success)", fontWeight: "bold" }}>
                          {row.amount}
                        </span>
                      );
                    }
                  },
                ]}
                rows={adjustments.map((adj) => ({
                  id: adj.id,
                  participant: `${adj.studentName} (${adj.username})`,
                  date: new Date(adj.createdAt).toLocaleString("ru-RU"),
                  reason: adj.reason,
                  amount: adj.points > 0 ? `+${adj.points}` : adj.points.toString(),
                }))}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const PromoCodePage = () => {
  const { push } = useToastStore();
  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isValidFormat = code.length >= 1;
  const hasInput = code.length > 0;
  const validationColor = !hasInput ? undefined : isValidFormat ? "var(--success)" : "var(--danger)";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!isValidFormat) {
      push({ title: "Слишком короткий промокод", variant: "error" });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await promoCodesApi.redeem(code);
      push({
        title: response.message,
        variant: response.accepted ? "success" : "error",
      });
      if (response.accepted) {
        setCode("");
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось активировать промокод",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <PageHeader
        title="Ввод промокода"
        subtitle="Активация промокодов для начисления бонусных баллов CTF, удвоения очков (x2) или применения временного множителя."
      />

      <Card>
        <div className="page-stack">
          <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
            Доступные виды бонусов по промокоду: добавление или корректировка баллов CTF, удвоение набранных очков (x2) и временный множитель баллов.
          </p>
          <form className="promo-form" onSubmit={handleSubmit}>
            <Input
              label="Промокод"
              placeholder="SPRING-CTF-2026"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              style={{ borderColor: validationColor, borderWidth: validationColor ? '2px' : '1px' }}
              error={hasInput && !isValidFormat ? "Минимум 1 символ" : undefined}
            />
            <Button type="submit" disabled={isSubmitting || (hasInput && !isValidFormat)}>
              {isSubmitting ? "Активируем..." : "Активировать"}
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
};

export const ParticipantLabsPage = () => {
  const { push } = useToastStore();
  const [activeTab, setActiveTab] = useState<"gradebook" | "summary">("gradebook");
  const [scores, setScores] = useState<LabScore[]>([]);
  const [gradebookRows, setGradebookRows] = useState<GradebookRowDto[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void Promise.all([
      labScoresApi.getParticipantScores().catch(() => [] as LabScore[]),
      groupsApi.getAll().catch(() => [] as Group[]),
      gradebookApi.getGradebook().catch(() => [] as GradebookRowDto[]),
    ])
      .then(([scoresData, groupsData, gbData]) => {
        setScores(scoresData);
        setGroups(groupsData);
        setGradebookRows(gbData);
      })
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить данные",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  const gradebookByStudentId = useMemo(
    () => new Map(gradebookRows.map((r) => [r.studentId, r])),
    [gradebookRows],
  );

  const selectedGroupName = useMemo(() => {
    return groups.find((g) => g.id === selectedGroupId)?.name || "";
  }, [groups, selectedGroupId]);

  const filteredScores = useMemo(() => {
    return scores.filter((score) => {
      const matchesGroup = selectedGroupId ? score.groupName === selectedGroupName : true;
      const matchesSearch = search.trim()
        ? score.studentName.toLowerCase().includes(search.toLowerCase())
        : true;
      return matchesGroup && matchesSearch;
    });
  }, [scores, selectedGroupId, selectedGroupName, search]);

  return (
    <div className="page-stack">
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость ЛР 1–8 и КТ 1–4 (по регламенту)
        </Button>
        <Button
          variant={activeTab === "summary" ? "primary" : "secondary"}
          onClick={() => setActiveTab("summary")}
        >
          Сводная таблица ЛР
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={false} />
      ) : isLoading ? (
        <Loader label="Загружаем баллы..." />
      ) : (
        <>
          <PageHeader
            title="Лабораторные работы"
            subtitle="Просмотр баллов участников за выполнение лабораторных работ."
          />

          <div className="admin-toolbar">
            <Input
              placeholder="Поиск по имени или фамилии..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="ui-field" style={{ margin: 0, minWidth: "200px" }}>
              <select
                className="ui-input"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
              >
                <option value="">Все группы</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <DataTable
            columns={[
              { key: "studentName", title: "Участник" },
              { key: "groupName", title: "Группа" },
              {
                key: "score",
                title: "Баллы за лаб",
                render: (row) => `${row.score} / 143`,
              },
              { 
                key: "v1Coefficient", 
                title: "Доля ЛР (L)",
                render: (row) => `${(row.v1Coefficient * 100).toFixed(2)}%`
              },
              {
                key: "acceptedLabs",
                title: "Зачтено ЛР",
                render: (row) => {
                  const gbRow = gradebookByStudentId.get(row.studentId);
                  return `${gbRow?.acceptedLabsCount ?? 0}/8`;
                },
              },
              {
                key: "eligibility",
                title: "Допуск ЛР",
                render: (row) => {
                  const gbRow = gradebookByStudentId.get(row.studentId);
                  if (!gbRow) return "Не подтверждён";
                  if (gbRow.isEligible) {
                    return (
                      <span style={{ color: "var(--success)", fontWeight: 500 }}>
                        {gbRow.acceptedLabsCount >= 8
                          ? "Допущен (8/8)"
                          : `Допущен вручную (${gbRow.acceptedLabsCount}/8)`}
                      </span>
                    );
                  }
                  return (
                    <span style={{ color: "var(--danger)", fontWeight: 500 }}>
                      {gbRow.acceptedLabsCount === 0 && row.score > 0
                        ? "Нет допуска (0/8 — зачёт не подтверждён)"
                        : `Нет допуска (${gbRow.acceptedLabsCount}/8)`}
                    </span>
                  );
                },
              },
              {
                key: "status",
                title: "Статус",
                render: (row) => formatParticipantStatus(row.status),
              },
            ]}
            rows={filteredScores}
          />
        </>
      )}
    </div>
  );
};


