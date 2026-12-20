import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Award,
  ClipboardCheck,
  Clock,
  Flag,
  History,
  ListChecks,
  Paperclip,
  Shield,
  Snowflake,
  Target,
  Ticket,
  Upload,
} from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { cn } from "@/shared/lib/cn";
import { compareStudentNames } from "@/shared/lib/sort";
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
import { CollapsibleDescription } from "@/shared/ui/CollapsibleDescription/CollapsibleDescription";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import {
  CompetitionCountdown,
  useCurrentTime,
} from "@/shared/ui/CompetitionCountdown/CompetitionCountdown";
import { GradebookView } from "@/features/gradebook/GradebookView";
import { formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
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
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary text-primary-foreground">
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

  const hasActiveCountdown = useMemo(
    () =>
      competitions.some((competition) => {
        const state = getCompetitionWindowState(competition);
        return (
          (state.isActiveStatus && state.isNotStarted && state.startDate !== null) ||
          (state.isWindowOpen && state.endDate !== null)
        );
      }),
    [competitions],
  );
  const nowMs = useCurrentTime(hasActiveCountdown);
  const now = new Date(nowMs);

  useEffect(() => {
    void Promise.all([
      competitionsApi.getAll({ includeTasks: false }),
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
    <div className="space-y-5">
      <PageHeader
        title={competitions.length === 1 ? "Страница соревнования" : "Соревнования"}
        subtitle="Обзор этапов, сроков, допуска и быстрых переходов участника."
      />

      {competitions.length > 0 ? (
        <div className="space-y-5">
          {competitions.map((competition) => {
            const linkedTest = tests.find((t) => t.competitionId === competition.id);
            const testUrl = linkedTest ? `/participant/test/${linkedTest.id}` : "/participant/test";
            const {
              isActiveStatus: isActive,
              startDate,
              endDate,
              isNotStarted,
              isEnded,
              isWindowOpen,
            } = getCompetitionWindowState(competition, now);

            let windowStateLabel = "Открыто (приём решений идёт)";
            let windowStateTone: "success" | "neutral" | "danger" | "warning" = "success";
            let windowStateTextClass = "text-success";
            if (!isActive) {
              windowStateLabel = "Закрыто организаторами";
              windowStateTone = "neutral";
              windowStateTextClass = "text-muted-foreground";
            } else if (isEnded) {
              windowStateLabel = "Завершено (срок сдачи истёк)";
              windowStateTone = "danger";
              windowStateTextClass = "text-danger";
            } else if (isNotStarted) {
              windowStateLabel = "Ожидает начала";
              windowStateTone = "warning";
              windowStateTextClass = "text-warning";
            }

            const actionLinkClass =
              "inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-sm border border-border bg-muted px-4 py-2.5 text-center text-sm font-semibold text-foreground transition-colors hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
            const disabledActionClass =
              "inline-flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-sm border border-border bg-muted px-4 py-2.5 text-center text-sm font-semibold text-muted-foreground opacity-50";

            return (
              <div key={competition.id} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-lg font-semibold text-foreground">
                          {competition.title}
                        </h3>
                        <Badge tone={windowStateTone}>{windowStateLabel}</Badge>
                      </div>
                      <CollapsibleDescription
                        storageKey={competition.id}
                        content={competition.description}
                        compact
                      />
                    </div>
                    {isActive && isNotStarted && startDate && (
                      <CompetitionCountdown
                        targetDate={startDate}
                        mode="until-start"
                        nowMs={nowMs}
                        variant="card"
                      />
                    )}
                    {isWindowOpen && endDate && (
                      <CompetitionCountdown
                        targetDate={endDate}
                        mode="until-end"
                        nowMs={nowMs}
                        variant="card"
                      />
                    )}
                    <dl className="divide-y divide-border">
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Старт</dt>
                        <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                          {startDate ? startDate.toLocaleString("ru-RU") : "Не указан (открыто сразу)"}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Финиш</dt>
                        <dd className="min-w-0 text-sm font-semibold text-foreground tabular-nums sm:text-right">
                          {endDate ? endDate.toLocaleString("ru-RU") : "Без ограничения по времени"}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Адм. статус</dt>
                        <dd className="min-w-0 text-sm font-semibold text-foreground sm:text-right">
                          {isActive ? "Активно (опубликовано)" : "Завершено"}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Окно сдачи</dt>
                        <dd
                          className={cn(
                            "min-w-0 text-sm font-semibold sm:text-right",
                            windowStateTextClass,
                          )}
                        >
                          {windowStateLabel}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Связанный тест</dt>
                        <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                          {linkedTest
                            ? linkedTest.title
                            : "Не привязан (доступен общий список тестов)"}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <dt className="shrink-0 text-sm text-muted-foreground">Доступ</dt>
                        <dd className="min-w-0 break-words text-sm font-semibold text-foreground sm:text-right">
                          {formatAudienceScopeLabel(competition)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </Card>

                <Card>
                  <div className="space-y-4">
                    <h3 className="text-base font-semibold text-foreground">Быстрые переходы</h3>
                    {isActive && isEnded && endDate && (
                      <div
                        role="alert"
                        className="rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-3.5 py-2.5 text-sm leading-relaxed text-warning"
                      >
                        Календарное окно сдачи этого соревнования завершилось (
                        {endDate.toLocaleDateString("ru-RU")}). Задачи закрыты для отправки на
                        странице CTF.
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {isActive ? (
                        <Link className={actionLinkClass} to={testUrl}>
                          <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{linkedTest ? "Перейти к тесту" : "Перейти к списку тестов"}</span>
                        </Link>
                      ) : (
                        <button type="button" className={disabledActionClass} disabled>
                          <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Перейти к тесту</span>
                        </button>
                      )}
                      {isActive ? (
                        <Link className={actionLinkClass} to="/participant/ctf">
                          <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {isWindowOpen ? "Открыть CTF" : "Открыть CTF (окно закрыто)"}
                          </span>
                        </Link>
                      ) : (
                        <button type="button" className={disabledActionClass} disabled>
                          <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Открыть CTF</span>
                        </button>
                      )}
                      <Link className={actionLinkClass} to="/participant/rating">
                        <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Смотреть рейтинг</span>
                      </Link>
                      <Link className={actionLinkClass} to="/participant/promo-code">
                        <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Ввести промокод</span>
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
          <p className="text-sm text-muted-foreground">Нет доступных соревнований.</p>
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
    <div className="space-y-5">
      <PageHeader
        title="Тесты"
        subtitle="Список доступных тестов и контрольных точек (КТ) для прохождения."
        actions={<Badge tone="info">{tests.length} тестов</Badge>}
      />

      {tests.length > 0 ? (
        <div className="grid grid-cols-1 gap-4">
          {tests.map((test) => {
            const attempt = attempts.find((a) => a.quizId === test.id);
            const isCompleted = attempt?.status === "COMPLETED";
            const isPendingReview = attempt?.status === "PENDING_REVIEW";
            const isInProgress = attempt?.status === "IN_PROGRESS";

            let btnText = "Начать тест";
            if (isCompleted) btnText = "Тест пройден";
            else if (isPendingReview) btnText = "На проверке";
            else if (isInProgress) btnText = "Продолжить тест";

            return (
              <Card key={test.id}>
                <div className="space-y-4">
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-foreground">{test.title}</h3>
                        {isCompleted && <Badge tone="success">Завершён</Badge>}
                        {isPendingReview && <Badge tone="warning">На проверке</Badge>}
                        {isInProgress && <Badge tone="info">Активная попытка</Badge>}
                        {test.visibilityScope === "TARGETED" && (
                          <Badge tone="neutral">{formatAudienceScopeLabel(test)}</Badge>
                        )}
                      </div>
                      <MarkdownContent
                        content={test.description}
                        compact
                        emptyText="Описание теста не указано."
                      />
                      {isCompleted && attempt && (
                        <p className="text-sm font-semibold text-success tabular-nums">
                          Статус: завершён · Ваш результат: {attempt.score} баллов
                        </p>
                      )}
                      {isPendingReview && (
                        <p className="text-sm font-semibold text-warning">
                          Статус: работа отправлена и ожидает проверки преподавателем
                        </p>
                      )}
                      {isInProgress && (
                        <p className="text-sm font-semibold text-primary">
                          Статус: попытка активна — нажмите «Продолжить тест» для возврата к
                          вопросам
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2 text-xs font-semibold text-muted-foreground tabular-nums md:flex-col md:items-end">
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1">
                        <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                        {test.questionsCount} заданий
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {test.timeLimitMinutes} мин
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1">
                        <Target className="h-3.5 w-3.5" aria-hidden="true" />
                        проходной балл: {test.passingScore ?? 0}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
                    {(isCompleted || isPendingReview) && (
                      <Button
                        variant="secondary"
                        className="w-full sm:w-auto"
                        onClick={() => navigate(`/participant/test/${test.id}`)}
                      >
                        {isPendingReview ? "Смотреть статус" : "Смотреть результат"}
                      </Button>
                    )}
                    <Button
                      className="w-full sm:w-auto"
                      onClick={() => navigate(`/participant/test/${test.id}`)}
                      disabled={isCompleted || isPendingReview}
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
          <p className="text-sm text-muted-foreground">
            Опубликованных тестов пока нет. Создайте и опубликуйте тест в админке.
          </p>
        </Card>
      )}
    </div>
  );
};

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
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Карточка задания"
        subtitle="Описание, метаданные, вложения, подсказки и отправка флага."
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
          className="rounded-sm border border-red-500/30 bg-red-500/[0.12] px-4 py-3 text-sm leading-relaxed text-danger"
        >
          <strong>Задание «First Blood Only» уже решено другим участником.</strong> Отправка решений по этой задаче
          закрыта.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)] lg:items-start">
        <Card>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="neutral">{task.category}</Badge>
              <strong className="text-base font-bold text-foreground tabular-nums">
                {task.points} pts
              </strong>
            </div>

            <div className="min-w-0 space-y-3">
              {task.taskCode && (
                <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {task.taskCode}
                </div>
              )}
              <h2 className="break-words text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                {task.title}
              </h2>
              <div className="min-w-0">
                <MarkdownContent content={task.description} emptyText="Описание задания отсутствует." />
              </div>
            </div>

            <div className="grid gap-2.5 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Paperclip className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Материалы</span>
              </div>
              {task.attachments && task.attachments.length > 0 ? (
                <ul className="grid gap-2 pl-4 text-sm">
                  {task.attachments.map((att, idx) => (
                    <li key={idx} className="min-w-0 break-all">
                      {/^https?:\/\//i.test(att) || att.startsWith("/") ? (
                        <a
                          href={att}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                        >
                          {att}
                        </a>
                      ) : (
                        <span className="text-foreground">{att}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Дополнительные файлы не прикреплены.
                </span>
              )}
            </div>
          </div>
        </Card>

        <Card className="lg:sticky lg:top-6">
          <div className="space-y-4">
            {!isFileUploadTask && (
              <form
                className="space-y-3 rounded-sm border border-border bg-muted p-3.5 sm:p-4"
                onSubmit={handleSubmit}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Flag className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Отправка флага</span>
                </div>
                <Input
                  label="Флаг"
                  placeholder="CTF{...}"
                  className="font-mono"
                  value={flag}
                  disabled={isFirstBloodLocked}
                  onChange={(event) => setFlag(event.target.value)}
                />
                <Button
                  type="submit"
                  className="w-full sm:w-auto"
                  disabled={isSubmitting || isFirstBloodLocked}
                >
                  {isSubmitting ? "Отправляем..." : "Отправить флаг"}
                </Button>
              </form>
            )}

            <form
              className={cn(
                "space-y-3",
                !isFileUploadTask && "border-t border-border pt-4",
              )}
              onSubmit={handleFileUpload}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Upload className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Загрузка файла решения</span>
              </div>
              <label className="ui-field">
                <span className="ui-field__label">Выберите файл (.pdf, .zip, .txt)</span>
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
                className="w-full sm:w-auto"
                variant={isFileUploadTask ? "primary" : "secondary"}
                disabled={isUploadingFile || !selectedFile || isFirstBloodLocked}
              >
                {isUploadingFile ? "Загружаем..." : "Отправить файл"}
              </Button>
            </form>

            <div className="grid gap-2.5 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <History className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>История попыток</span>
              </div>
              {history.length > 0 ? (
                <ul className="grid gap-2 text-sm">
                  {history.map((item) => {
                    const isItemCorrect = Boolean(item.correct ?? (item as any).isCorrect);
                    return (
                      <li
                        key={item.attemptId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2"
                      >
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {new Date(item.submittedAt).toLocaleString("ru-RU")}
                        </span>
                        <span
                          className={cn(
                            "text-xs font-semibold tabular-nums",
                            isItemCorrect ? "text-success" : "text-danger",
                          )}
                        >
                          {isItemCorrect ? `верно (+${item.earnedPoints ?? 0})` : "неверно"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <span className="text-sm text-muted-foreground">Попыток пока нет.</span>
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
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>("");
  const [adjustments, setAdjustments] = useState<ScoreAdjustmentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [competitionChecked, setCompetitionChecked] = useState(false);

  const ctfMetaLoadedRef = useRef(false);

  useEffect(() => {
    if (activeTab !== "ctf" || ctfMetaLoadedRef.current) {
      return;
    }
    ctfMetaLoadedRef.current = true;

    void competitionsApi.getAll({ includeTasks: false })
      .then((comps) => {
        setCompetitions(comps);
        if (comps.length > 0) {
          const now = new Date();
          const defaultComp =
            comps.find((comp) => getCompetitionWindowState(comp, now).isWindowOpen) ||
            comps.find((comp) => comp.status === "active" || comp.status === "published") ||
            comps[0];
          setSelectedCompetitionId((curr) => curr || defaultComp?.id || "");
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
  }, [activeTab]);

  const selectedCompetition = useMemo(
    () => competitions.find((c) => c.id === selectedCompetitionId) ?? null,
    [competitions, selectedCompetitionId],
  );

  const leaderboardHidden = useMemo(() => {
    if (selectedCompetitionId) {
      return Boolean(selectedCompetition?.leaderboardHidden);
    }
    const now = new Date();
    return competitions.some(
      (comp) => getCompetitionWindowState(comp, now).isWindowOpen && comp.leaderboardHidden,
    );
  }, [competitions, selectedCompetition, selectedCompetitionId]);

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
          studentId: entry.studentId ?? null,
          place: index + 1,
          participant: entry.username || entry.participant,
          fullName: entry.fullName ?? null,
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

    const sseUrl = selectedCompetitionId
      ? `/api/leaderboard/live?competitionId=${encodeURIComponent(selectedCompetitionId)}`
      : "/api/leaderboard/live";

    const closeSse = connectSseStream(sseUrl, {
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
          .getAll(undefined, undefined, selectedCompetitionId || undefined)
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
  }, [activeTab, competitionChecked, leaderboardHidden, selectedCompetitionId, push]);

  const visibleAdjustments = useMemo(
    () =>
      selectedCompetitionId
        ? adjustments.filter((adj) => !adj.competitionId || adj.competitionId === selectedCompetitionId)
        : adjustments,
    [adjustments, selectedCompetitionId],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)
        </Button>
        <Button
          variant={activeTab === "ctf" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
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
            subtitle="Таблица результатов участников выбранного соревнования и журнал начислений/списаний баллов."
          />
          {competitions.length > 0 && (
            <Card>
              <label className="ui-field max-w-md min-w-0">
                <span className="ui-field__label">Соревнование CTF</span>
                <select
                  aria-label="Соревнование CTF"
                  className="ui-input"
                  value={selectedCompetitionId}
                  onChange={(e) => setSelectedCompetitionId(e.target.value)}
                >
                  <option value="">Все соревнования (сумма баллов)</option>
                  {competitions.map((comp) => {
                    const statusText =
                      comp.status === "completed" || comp.status === "archived"
                        ? "Завершено"
                        : "Активно";
                    return (
                      <option key={comp.id} value={comp.id}>
                        {comp.title} [{statusText}] — {formatAudienceScopeLabel(comp)}
                      </option>
                    );
                  })}
                </select>
              </label>
            </Card>
          )}
          {leaderboardHidden ? (
            <Card>
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <span className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full bg-muted text-primary">
                  <Snowflake className="h-7 w-7" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-semibold text-foreground sm:text-xl">
                  Рейтинг временно заморожен организаторами
                </h3>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Результаты соревнования скрыты. Продолжайте решать задачи!
                </p>
              </div>
            </Card>
          ) : (
            <DataTable
              columns={[
                {
                  key: "place",
                  title: "Место",
                  render: (row: any) => <span className="tabular-nums font-semibold">{row.place}</span>,
                },
                {
                  key: "participant",
                  title: "Участник",
                  render: (row: LeaderboardRow) => row.fullName?.trim() || row.participant,
                },
                { key: "group", title: "Группа" },
                {
                  key: "score",
                  title: "Баллы CTF",
                  render: (row: any) => <span className="tabular-nums font-semibold">{row.score}</span>,
                },
                {
                  key: "solved",
                  title: "Решено",
                  render: (row: any) => <span className="tabular-nums">{row.solved}</span>,
                },
              ]}
              rows={rows}
              rowClassName={(row) =>
                currentUser &&
                (row.participant === currentUser.username ||
                  row.participant === currentUser.email ||
                  row.participant === currentUser.fullName ||
                  Boolean(row.fullName && currentUser.fullName && row.fullName === currentUser.fullName))
                  ? "highlighted-row"
                  : ""
              }
            />
          )}

          <div className="space-y-4 pt-4">
            <PageHeader
              title="История корректировок баллов"
              subtitle="Записи о ручном изменении баллов участников преподавателями."
            />
            <DataTable
              columns={[
                { key: "participant", title: "Участник" },
                {
                  key: "date",
                  title: "Когда",
                  render: (row: any) => <span className="tabular-nums">{row.date}</span>,
                },
                { key: "reason", title: "За что" },
                {
                  key: "amount",
                  title: "Сколько",
                  render: (row: any) => {
                    const isNegative = row.amount.startsWith("-");
                    return (
                      <span
                        className={cn(
                          "font-bold tabular-nums",
                          isNegative ? "text-danger" : "text-success",
                        )}
                      >
                        {row.amount}
                      </span>
                    );
                  },
                },
              ]}
              rows={visibleAdjustments.map((adj) => ({
                id: adj.id,
                participant: `${adj.studentName} (${adj.username})`,
                date: new Date(adj.createdAt).toLocaleString("ru-RU"),
                reason: adj.reason,
                amount: adj.points > 0 ? `+${adj.points}` : adj.points.toString(),
              }))}
            />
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
    <div className="space-y-5">
      <PageHeader
        title="Ввод промокода"
        subtitle="Активация промокодов для начисления бонусных баллов CTF, удвоения очков (x2) или применения временного множителя."
      />

      <Card className="max-w-2xl">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Доступные виды бонусов по промокоду: добавление или корректировка баллов CTF, удвоение
            набранных очков (x2) и временный множитель баллов.
          </p>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={handleSubmit}
          >
            <div className="min-w-0 flex-1">
              <Input
                label="Промокод"
                placeholder="SPRING-CTF-2026"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                className={cn(
                  hasInput && isValidFormat && "border-success focus:border-success",
                )}
                error={hasInput && !isValidFormat ? "Минимум 1 символ" : undefined}
              />
            </div>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={isSubmitting || (hasInput && !isValidFormat)}
            >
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
    return scores
      .filter((score) => {
        const matchesGroup = selectedGroupId ? score.groupName === selectedGroupName : true;
        const matchesSearch = search.trim()
          ? score.studentName.toLowerCase().includes(search.toLowerCase())
          : true;
        return matchesGroup && matchesSearch;
      })
      .sort(
        (a, b) =>
          compareStudentNames(a.studentName, b.studentName) ||
          a.studentId.localeCompare(b.studentId),
      );
  }, [scores, selectedGroupId, selectedGroupName, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость ЛР 1–8 и КТ 1–4 (по регламенту)
        </Button>
        <Button
          variant={activeTab === "summary" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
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

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input
                placeholder="Поиск по имени или фамилии..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <label className="ui-field w-full sm:w-56">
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
                render: (row) => <span className="tabular-nums">{`${row.score} / 143`}</span>,
              },
              {
                key: "v1Coefficient",
                title: "Доля ЛР (L)",
                render: (row) => (
                  <span className="tabular-nums">{`${(row.v1Coefficient * 100).toFixed(2)}%`}</span>
                ),
              },
              {
                key: "acceptedLabs",
                title: "Зачтено ЛР",
                render: (row) => {
                  const gbRow = gradebookByStudentId.get(row.studentId);
                  return <span className="tabular-nums">{`${gbRow?.acceptedLabsCount ?? 0}/8`}</span>;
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
                      <span className="font-medium text-success">
                        {gbRow.acceptedLabsCount >= 8
                          ? "Допущен (8/8)"
                          : `Допущен вручную (${gbRow.acceptedLabsCount}/8)`}
                      </span>
                    );
                  }
                  return (
                    <span className="font-medium text-danger">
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


