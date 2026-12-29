import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Award,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  FileDown,
  Flag,
  History,
  ListChecks,
  Lock,
  Paperclip,
  RefreshCw,
  Snowflake,
  Target,
  Ticket,
} from "lucide-react";
import { Link, Navigate, useInRouterContext, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { cn } from "@/shared/lib/cn";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { TaskHintsSection } from "@/features/challenges/ui/TaskHintsSection";
import { SeasonalBrandIcon } from "@/features/seasonal/ui/SeasonalBrandIcon";
import { SeasonalToggle } from "@/features/seasonal/ui/SeasonalToggle";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
import { ApiError, authTokenStorage, connectSseStream } from "@/shared/api/client";
import { attemptsApi } from "@/shared/api/services/attempts";
import type { AttemptHistoryEntry, FlagRateLimitStatus } from "@/shared/api/services/attempts";
import { challengesApi } from "@/shared/api/services/challenges";
import type { Challenge } from "@/shared/api/services/challenges";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import type { LeaderboardRow } from "@/shared/api/services/leaderboard";
import { testsApi } from "@/shared/api/services/tests";
import type { CtfTest, QuizAttempt } from "@/shared/api/services/tests";
import { competitionsApi, getCompetitionWindowState } from "@/shared/api/services/competitions";
import type { Competition } from "@/shared/types/competition";
import { scoreAdjustmentsApi } from "@/shared/api/services/scoreAdjustments";
import type { ScoreAdjustmentResponse } from "@/shared/api/services/scoreAdjustments";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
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
import { ParticipantLabsView } from "@/features/labs/ParticipantLabsView";
import { ParticipantPromoCodesView } from "@/features/promo/ui/ParticipantPromoCodesView";
import { formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
import "./pages.css";

const USERNAME_CLIENT_PATTERN = /^[a-zA-Z0-9_.-]{3,50}$/;

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Лёгкая",
  medium: "Средняя",
  hard: "Сложная",
  insane: "Экспертная",
  expert: "Экспертная",
  легкая: "Лёгкая",
  лёгкая: "Лёгкая",
  средняя: "Средняя",
  сложная: "Сложная",
};

export const formatDifficultyLabel = (difficulty?: string | null): string => {
  const trimmed = difficulty?.trim();
  if (!trimmed) return "—";
  return DIFFICULTY_LABELS[trimmed.toLowerCase()] ?? trimmed;
};

export const RegisterPage = () => {
  const { push } = useToastStore();
  const { currentUser, isAuthenticated, register, isLoading, isSessionHydrated, restoreSession } =
    useAuthStore();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [touched, setTouched] = useState({
    username: false,
    password: false,
    confirmPassword: false,
  });
  const [submitted, setSubmitted] = useState(false);
  const hasStoredToken = Boolean(authTokenStorage.get());

  useEffect(() => {
    document.title = "Регистрация — CTF Платформа";
  }, []);

  useEffect(() => {
    if (!isSessionHydrated && hasStoredToken) {
      void restoreSession();
    }
  }, [hasStoredToken, isSessionHydrated, restoreSession]);

  if (!isSessionHydrated && hasStoredToken) {
    return <Loader label="Проверяем сессию..." />;
  }

  if (currentUser && isAuthenticated) {
    const target = currentUser.role === "admin" ? "/admin/dashboard" : "/participant/dashboard";
    return <Navigate to={target} replace />;
  }

  const trimmedUsername = username.trim();
  const rawUsernameError = !trimmedUsername
    ? "Введите имя пользователя"
    : !USERNAME_CLIENT_PATTERN.test(trimmedUsername)
      ? "От 3 до 50 символов: латинские буквы, цифры, '.', '_', '-' (без символа @)"
      : null;
  const rawPasswordError = !password
    ? "Введите пароль"
    : password.length < 8 || password.length > 72
      ? "Длина пароля должна быть от 8 до 72 символов"
      : null;
  const rawConfirmPasswordError = !confirmPassword
    ? "Подтвердите пароль"
    : confirmPassword !== password
      ? "Пароли не совпадают"
      : null;

  const usernameError =
    submitted || (touched.username && trimmedUsername.length > 0) ? rawUsernameError : null;
  const passwordError =
    submitted || (touched.password && password.length > 0) ? rawPasswordError : null;
  const confirmPasswordError =
    submitted || (touched.confirmPassword && confirmPassword.length > 0)
      ? rawConfirmPasswordError
      : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setTouched({ username: true, password: true, confirmPassword: true });

    if (rawUsernameError || rawPasswordError || rawConfirmPasswordError) {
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
              <SeasonalBrandIcon />
              <span className="text-sm font-bold text-foreground">CTF Платформа</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ThemeToggle compact />
              <SeasonalToggle variant="compact" />
            </div>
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

          <form className="mt-6 grid gap-4" onSubmit={handleSubmit} noValidate>
            <div className="ui-field">
              <label htmlFor="register-username" className="ui-field__label">
                Имя пользователя (логин)
              </label>
              <input
                id="register-username"
                placeholder="ivanov_21"
                autoComplete="username"
                maxLength={50}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (!touched.username) {
                    setTouched((prev) => ({ ...prev, username: true }));
                  }
                }}
                onBlur={() => setTouched((prev) => ({ ...prev, username: true }))}
                required
                aria-invalid={usernameError ? true : undefined}
                aria-describedby={
                  usernameError
                    ? "register-username-hint register-username-error"
                    : "register-username-hint"
                }
                className={cn("ui-input", usernameError && "ui-input--error")}
              />
              <span id="register-username-hint" className="text-xs text-muted-foreground">
                Латинские буквы, цифры, символы «.», «_», «-» (3–50 символов, без @).
              </span>
              {usernameError && (
                <span id="register-username-error" role="alert" className="ui-field__error">
                  {usernameError}
                </span>
              )}
            </div>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              maxLength={150}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Input
              label="Шифр / токен студента"
              autoComplete="off"
              maxLength={64}
              value={studentCode}
              onChange={(event) => setStudentCode(event.target.value)}
              required
            />
            <div className="ui-field">
              <label htmlFor="register-password" className="ui-field__label">
                Пароль
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="От 8 до 72 символов"
                  maxLength={72}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (!touched.password) {
                      setTouched((prev) => ({ ...prev, password: true }));
                    }
                  }}
                  onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                  required
                  aria-invalid={passwordError ? true : undefined}
                  aria-describedby={
                    passwordError
                      ? "register-password-hint register-password-error"
                      : "register-password-hint"
                  }
                  className={cn("ui-input pr-10", passwordError && "ui-input--error")}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <span id="register-password-hint" className="text-xs text-muted-foreground">
                Минимум 8 символов (максимум 72).
              </span>
              {passwordError && (
                <span id="register-password-error" role="alert" className="ui-field__error">
                  {passwordError}
                </span>
              )}
            </div>
            <div className="ui-field">
              <label htmlFor="register-confirm-password" className="ui-field__label">
                Подтверждение пароля
              </label>
              <div className="relative">
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Повторите пароль"
                  maxLength={72}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (!touched.confirmPassword) {
                      setTouched((prev) => ({ ...prev, confirmPassword: true }));
                    }
                  }}
                  onBlur={() => setTouched((prev) => ({ ...prev, confirmPassword: true }))}
                  required
                  aria-invalid={confirmPasswordError ? true : undefined}
                  aria-describedby={
                    confirmPasswordError
                      ? "register-confirm-password-hint register-confirm-password-error"
                      : "register-confirm-password-hint"
                  }
                  className={cn("ui-input pr-10", confirmPasswordError && "ui-input--error")}
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? "Скрыть подтверждение пароля" : "Показать подтверждение пароля"}
                  aria-pressed={showConfirmPassword}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <span id="register-confirm-password-hint" className="text-xs text-muted-foreground">
                Должен совпадать с введённым паролем.
              </span>
              {confirmPasswordError && (
                <span id="register-confirm-password-error" role="alert" className="ui-field__error">
                  {confirmPasswordError}
                </span>
              )}
            </div>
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
  const [loadError, setLoadError] = useState<string | null>(null);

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

  const loadCompetitions = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [comps, testRows] = await Promise.all([
        competitionsApi.getAll({ includeTasks: false }),
        testsApi.getPublished(),
      ]);
      if (competitionId) {
        setCompetitions(comps.filter((c) => c.id === competitionId));
      } else {
        setCompetitions(comps);
      }
      setTests(testRows);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить соревнования";
      setLoadError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [push, competitionId]);

  useEffect(() => {
    void loadCompetitions();
  }, [loadCompetitions]);

  if (isLoading) {
    return <Loader label="Загружаем соревнования..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Соревнования"
          subtitle="Обзор этапов, сроков, допуска и быстрых переходов участника."
        />
        <ErrorState
          title="Не удалось загрузить соревнования"
          message={loadError}
          onRetry={() => void loadCompetitions()}
          homeTo="/participant"
        />
      </div>
    );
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
            const requiredTests = competition.requiredTests ?? [];
            const unpassedRequiredTests = requiredTests.filter((rt) => !rt.passed);
            const firstUnpassedRequiredTest = unpassedRequiredTests[0];
            const testUrl = firstUnpassedRequiredTest
              ? `/participant/test/${firstUnpassedRequiredTest.testId}`
              : linkedTest
                ? `/participant/test/${linkedTest.id}`
                : "/participant/test";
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
                        <div className="flex flex-wrap gap-1.5">
                          {competition.testMode && (
                            <Badge tone="warning">Тестовое CTF</Badge>
                          )}
                          <Badge tone={windowStateTone}>{windowStateLabel}</Badge>
                        </div>
                      </div>
                      {competition.testMode && (
                        <p className="text-xs font-medium text-warning">
                          Тренировочное соревнование: баллы условные и не идут в рейтинг, ведомость и игры.
                        </p>
                      )}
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
                      {requiredTests.length > 0 && (
                        <div className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                          <dt className="shrink-0 text-sm text-muted-foreground">Допуск к CTF</dt>
                          <dd
                            className={cn(
                              "min-w-0 break-words text-sm font-semibold sm:text-right",
                              competition.accessLocked ? "text-warning" : "text-success",
                            )}
                          >
                            {competition.accessLocked
                              ? `Требуется пройти: ${unpassedRequiredTests.map((t) => t.title).join(", ")}`
                              : "Допуск получен"}
                          </dd>
                        </div>
                      )}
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
                        <Link
                          className={actionLinkClass}
                          to={`/participant/ctf?ctf=${encodeURIComponent(competition.id)}`}
                        >
                          {competition.accessLocked ? (
                            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {competition.accessLocked
                              ? "Открыть CTF (требуется тест)"
                              : isWindowOpen
                                ? "Открыть CTF"
                                : "Открыть CTF (окно закрыто)"}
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
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadTests = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [testRows, attemptRows] = await Promise.all([
        testsApi.getPublished(),
        testsApi.getAttempts(),
      ]);
      setTests(testRows);
      setAttempts(attemptRows);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить тесты";
      setLoadError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadTests();
  }, [loadTests]);

  if (isLoading) {
    return <Loader label="Загружаем тесты..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Тесты"
          subtitle="Список доступных тестов и контрольных точек (КТ) для прохождения."
        />
        <ErrorState
          title="Не удалось загрузить тесты"
          message={loadError}
          onRetry={() => void loadTests()}
          homeTo="/participant"
        />
      </div>
    );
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
            const testAttempts = attempts
              .filter((a) => a.quizId === test.id)
              .sort((a, b) => {
                const numDiff = (a.attemptNumber ?? 1) - (b.attemptNumber ?? 1);
                if (numDiff !== 0) return numDiff;
                const aTime = new Date(a.completedAt || a.startedAt || 0).getTime();
                const bTime = new Date(b.completedAt || b.startedAt || 0).getTime();
                return aTime - bTime;
              });
            const inProgressAttempt = testAttempts.find((a) => a.status === "IN_PROGRESS");
            const pendingReviewAttempt = testAttempts.find((a) => a.status === "PENDING_REVIEW");
            const completedAttempts = testAttempts.filter((a) => a.status === "COMPLETED");
            const latestCompletedAttempt =
              completedAttempts.length > 0 ? completedAttempts[completedAttempts.length - 1] : undefined;
            const completedCount = completedAttempts.length;
            const allowedAttempts = (test.maxAttempts ?? 1) + (test.studentExtraAttempts ?? 0);
            const usedAttempts = completedCount + (pendingReviewAttempt ? 1 : 0);
            const isInProgress = Boolean(inProgressAttempt);
            const isPendingReview = !isInProgress && Boolean(pendingReviewAttempt);
            const isCompleted = !isInProgress && !isPendingReview && Boolean(latestCompletedAttempt);
            const canRetake =
              !isInProgress && !isPendingReview && completedCount > 0 && completedCount < allowedAttempts;

            let btnText = "Начать тест";
            if (isInProgress) btnText = "Продолжить тест";
            else if (isPendingReview) btnText = "На проверке";
            else if (canRetake) btnText = "Пройти повторно";
            else if (isCompleted) btnText = "Тест пройден";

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
                        {test.requiredForCtfAccess && test.competitionId && (
                          <Badge tone="info">Допуск к CTF</Badge>
                        )}
                        {test.visibilityScope === "TARGETED" && (
                          <Badge tone="neutral">{formatAudienceScopeLabel(test)}</Badge>
                        )}
                      </div>
                      <MarkdownContent
                        content={test.description}
                        compact
                        emptyText="Описание теста не указано."
                      />
                      {isCompleted && latestCompletedAttempt && (
                        <p className="text-sm font-semibold text-success tabular-nums">
                          Статус: завершён ·{" "}
                          {completedCount > 1
                            ? `Последний результат (попытка #${latestCompletedAttempt.attemptNumber ?? completedCount}): `
                            : "Ваш результат: "}
                          {latestCompletedAttempt.score} баллов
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
                      {(allowedAttempts > 1 || usedAttempts > 0) && (
                        <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1">
                          Попытки: {usedAttempts} / {allowedAttempts}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
                    {isCompleted &&
                      latestCompletedAttempt &&
                      test.requiredForCtfAccess &&
                      test.competitionId &&
                      latestCompletedAttempt.score >= (test.passingScore ?? 0) && (
                        <Button
                          className="w-full sm:w-auto"
                          onClick={() =>
                            navigate(`/participant/ctf?ctf=${encodeURIComponent(test.competitionId!)}`)
                          }
                        >
                          Перейти к CTF
                        </Button>
                      )}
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
                      disabled={isPendingReview || (isCompleted && !canRetake)}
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
            Сейчас нет доступных тестов. Когда преподаватель опубликует тест, он появится в этом разделе.
          </p>
        </Card>
      )}
    </div>
  );
};

const getAttachmentFilename = (att: string): string => {
  const cleaned = att.split(/[?#]/)[0] ?? att;
  const lastSegment = cleaned.split("/").filter(Boolean).pop();
  if (!lastSegment) {
    return att;
  }
  try {
    return decodeURIComponent(lastSegment);
  } catch {
    return lastSegment;
  }
};

export const ParticipantTaskPage = () => {
  const { taskId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { push } = useToastStore();
  const [task, setTask] = useState<Challenge | null>(null);
  const [siblingTasks, setSiblingTasks] = useState<Challenge[]>([]);
  const [history, setHistory] = useState<AttemptHistoryEntry[]>([]);
  const [flag, setFlag] = useState("");
  const [rateLimit, setRateLimit] = useState<FlagRateLimitStatus | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);
  const currentTaskRef = useRef<Challenge | null>(null);
  currentTaskRef.current = task;
  const previousCooldownRef = useRef(0);

  const applyRateLimit = useCallback((status: FlagRateLimitStatus | null) => {
    if (!status) {
      return;
    }
    setRateLimit(status);
    setCooldownSeconds(Math.max(0, Math.ceil(status.retryAfterSeconds)));
  }, []);

  const refreshSubmitStatus = useCallback(
    async (targetTaskId: string, isCancelled?: () => boolean) => {
      try {
        const status = await attemptsApi.getSubmitStatus(targetTaskId);
        if (isCancelled?.()) {
          return;
        }
        applyRateLimit(status);
      } catch {
        // Ignore rate-limit status errors (e.g., non-student preview or transient error)
      }
    },
    [applyRateLimit],
  );

  const activeCompetitionParam = searchParams.get("ctf")?.trim() || null;

  const visibleHistory = useMemo(() => {
    if (!activeCompetitionParam) {
      return history;
    }
    return history.filter((item) => {
      if (item.competitionId) {
        return item.competitionId === activeCompetitionParam;
      }
      return !item.testCompetition;
    });
  }, [history, activeCompetitionParam]);

  const backToCtfUrl = useMemo(() => {
    const params = new URLSearchParams();
    const ctf = activeCompetitionParam;
    const topic = searchParams.get("topic");
    if (ctf) params.set("ctf", ctf);
    if (topic) params.set("topic", topic);
    const qs = params.toString();
    return qs ? `/participant/ctf?${qs}` : "/participant/ctf";
  }, [activeCompetitionParam, searchParams]);

  const handleRetryLoad = useCallback(() => {
    setReloadVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!task?.title) {
      return;
    }
    const previousTitle = document.title;
    document.title = `${task.title} — CTF Платформа`;
    return () => {
      document.title = previousTitle;
    };
  }, [task?.title]);

  useEffect(() => {
    if (!taskId) {
      setSiblingTasks([]);
      return;
    }
    let cancelled = false;
    const maybePromise = competitionsApi.getAll();
    if (!maybePromise || typeof maybePromise.then !== "function") {
      return;
    }
    void maybePromise
      .then((comps) => {
        if (cancelled || !Array.isArray(comps)) {
          return;
        }
        const now = new Date();
        let targetComp: Competition | undefined;
        if (activeCompetitionParam) {
          targetComp = comps.find((comp) => comp.id === activeCompetitionParam);
        } else {
          targetComp =
            comps.find(
              (comp) =>
                !comp.accessLocked &&
                getCompetitionWindowState(comp, now).isWindowOpen &&
                (comp.tasks ?? []).some((t) => t.id === taskId),
            ) ?? comps.find((comp) => (comp.tasks ?? []).some((t) => t.id === taskId));
        }
        setSiblingTasks(targetComp?.tasks ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setSiblingTasks([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCompetitionParam, taskId]);

  useEffect(() => {
    if (!taskId) {
      setIsLoading(false);
      setLoadError("Не указан идентификатор задания.");
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setTask(null);
    setHistory([]);
    setFlag("");
    setRateLimit(null);
    setCooldownSeconds(0);

    void Promise.all([
      challengesApi.getById(taskId, activeCompetitionParam ?? undefined),
      attemptsApi.getHistory(taskId),
    ])
      .then(([challenge, attemptHistory]) => {
        if (cancelled) return;
        setTask(challenge);
        setHistory(attemptHistory);
        void refreshSubmitStatus(taskId, () => cancelled);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "Не удалось загрузить задание";
        setLoadError(message);
        push({
          title: message,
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
            const matchesCompetition =
              !activeCompetitionParam ||
              !data.competitionId ||
              data.competitionId === activeCompetitionParam;
            const matchesCurrent = Boolean(
              latest &&
                matchesCompetition &&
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
  }, [activeCompetitionParam, push, refreshSubmitStatus, taskId, reloadVersion]);

  useEffect(() => {
    const prev = previousCooldownRef.current;
    previousCooldownRef.current = cooldownSeconds;
    if (cooldownSeconds <= 0) {
      if (prev > 0 && taskId) {
        void refreshSubmitStatus(taskId);
      }
      return;
    }

    const timer = window.setInterval(() => {
      setCooldownSeconds((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [cooldownSeconds, refreshSubmitStatus, taskId]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!task || flag.trim().length === 0 || cooldownSeconds > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await challengesApi.submitFlag(
        task.id,
        flag,
        activeCompetitionParam ?? undefined,
      );
      const isCorrect = Boolean(response.correct ?? response.isCorrect);
      const toastTitle =
        isCorrect && response.pointsAdded > 0 && !response.message.includes(String(response.pointsAdded))
          ? `${response.message} (+${response.pointsAdded} баллов)`
          : response.message || (isCorrect ? `Флаг принят! Начислено баллов: ${response.pointsAdded}` : "Неверный флаг");
      push({
        title: toastTitle,
        variant: isCorrect ? "success" : "error",
      });
      if (response.rateLimit) {
        applyRateLimit(response.rateLimit);
      } else {
        void refreshSubmitStatus(task.id);
      }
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
        setFlag("");
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const retrySec =
          typeof error.retryAfterSeconds === "number" && error.retryAfterSeconds > 0
            ? Math.ceil(error.retryAfterSeconds)
            : 0;
        if (retrySec > 0) {
          setCooldownSeconds(retrySec);
        }
        setRateLimit((prev) => {
          const maxMin = error.maxAttemptsMinute ?? prev?.maxAttemptsMinute ?? 5;
          const maxHour = error.maxAttemptsHour ?? prev?.maxAttemptsHour ?? 25;
          const remMin = error.remainingAttemptsMinute ?? prev?.remainingAttemptsMinute ?? 0;
          const remHour = error.remainingAttemptsHour ?? prev?.remainingAttemptsHour ?? maxHour;
          return {
            remainingAttemptsMinute: remMin,
            maxAttemptsMinute: maxMin,
            remainingAttemptsHour: remHour,
            maxAttemptsHour: maxHour,
            retryAfterSeconds: retrySec,
          };
        });
      }
      push({
        title: error instanceof Error ? error.message : "Не удалось отправить флаг",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем задание..." />;
  }

  if (!task) {
    return (
      <div className="min-w-0 space-y-5">
        <div>
          <Link
            to={backToCtfUrl}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-primary transition-colors hover:bg-surface-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            ← К списку CTF
          </Link>
        </div>
        <PageHeader
          title="Не удалось загрузить задание"
          subtitle="Попробуйте повторить загрузку или вернитесь к списку заданий CTF."
        />
        <Card>
          <div className="space-y-4">
            <p className="text-sm font-medium text-danger" role="alert">
              {loadError ?? "Задание не найдено или временно недоступно."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button type="button" onClick={handleRetryLoad} className="w-full sm:w-auto">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Повторить</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(backToCtfUrl)}
                className="w-full sm:w-auto"
              >
                ← К списку CTF
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const isSolvedByMe = visibleHistory.some((item) =>
    Boolean(item.correct ?? item.isCorrect),
  );
  const isFirstBloodLocked = Boolean(task.isFirstBloodOnly && task.firstBloodTaken && !isSolvedByMe);
  const difficultyLabel = formatDifficultyLabel(task.difficulty);

  const currentTaskIndex = siblingTasks.findIndex((item) => item.id === task.id);
  const prevTask = currentTaskIndex > 0 ? siblingTasks[currentTaskIndex - 1] : null;
  const nextTask =
    currentTaskIndex >= 0 && currentTaskIndex < siblingTasks.length - 1
      ? siblingTasks[currentTaskIndex + 1]
      : null;
  const buildSiblingTaskUrl = (targetId: string) => {
    const qs = searchParams.toString();
    return qs ? `/participant/tasks/${targetId}?${qs}` : `/participant/tasks/${targetId}`;
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={backToCtfUrl}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-primary transition-colors hover:bg-surface-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ← К списку CTF
        </Link>
        {(prevTask || nextTask) && (
          <div className="flex flex-wrap items-center gap-2">
            {prevTask && (
              <Link
                to={buildSiblingTaskUrl(prevTask.id)}
                className="inline-flex min-h-[36px] items-center rounded-sm border border-border bg-surface px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={prevTask.title}
              >
                ← Пред. задача
              </Link>
            )}
            {nextTask && (
              <Link
                to={buildSiblingTaskUrl(nextTask.id)}
                className="inline-flex min-h-[36px] items-center rounded-sm border border-border bg-surface px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={nextTask.title}
              >
                След. задача →
              </Link>
            )}
          </div>
        )}
      </div>

      <PageHeader
        title="Карточка задания"
        subtitle="Описание, метаданные, вложения и отправка решения."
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
            <Badge tone="info">{difficultyLabel}</Badge>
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
              <Badge tone="neutral">{task.category || "Без категории"}</Badge>
              <strong className="text-base font-bold text-foreground tabular-nums">
                {task.points} б.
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
              <TaskHintsSection taskId={task.id} />
            </div>

            <div className="grid gap-2.5 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Paperclip className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Материалы</span>
              </div>
              {task.attachments && task.attachments.length > 0 ? (
                <ul className="grid gap-2 text-sm">
                  {task.attachments.map((att, idx) => {
                    const isLink = /^https?:\/\//i.test(att) || att.startsWith("/");
                    const fileName = getAttachmentFilename(att);
                    return (
                      <li key={idx} className="min-w-0 break-all">
                        {isLink ? (
                          <a
                            href={att}
                            download={fileName}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                          >
                            <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{fileName}</span>
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-foreground">
                            <FileDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span>{att}</span>
                          </span>
                        )}
                      </li>
                    );
                  })}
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
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                value={flag}
                disabled={isSolvedByMe || isFirstBloodLocked || cooldownSeconds > 0}
                onChange={(event) => setFlag(event.target.value)}
              />
              {!isSolvedByMe && !isFirstBloodLocked && rateLimit && (
                <p
                  className={cn(
                    "m-0 text-xs tabular-nums",
                    rateLimit.remainingAttemptsMinute <= 1 || rateLimit.remainingAttemptsHour <= 2
                      ? "font-medium text-warning"
                      : "text-muted-foreground",
                  )}
                >
                  Осталось попыток: {rateLimit.remainingAttemptsMinute} из{" "}
                  {rateLimit.maxAttemptsMinute} за минуту · {rateLimit.remainingAttemptsHour} из{" "}
                  {rateLimit.maxAttemptsHour} за час
                </p>
              )}
              {!isSolvedByMe && !isFirstBloodLocked && cooldownSeconds > 0 && (
                <p
                  role="status"
                  aria-live="polite"
                  className="m-0 rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-2.5 py-1.5 text-xs font-medium text-warning tabular-nums"
                >
                  Подождите {cooldownSeconds} сек перед следующей попыткой
                </p>
              )}
              <Button
                type="submit"
                className="w-full sm:w-auto"
                disabled={
                  isSolvedByMe ||
                  isSubmitting ||
                  isFirstBloodLocked ||
                  cooldownSeconds > 0 ||
                  flag.trim().length === 0
                }
              >
                {isSubmitting ? "Отправляем..." : "Отправить флаг"}
              </Button>
            </form>

            <div className="grid gap-2.5 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <History className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>История попыток</span>
              </div>
              {visibleHistory.length > 0 ? (
                <ul className="grid gap-2 text-sm">
                  {visibleHistory.map((item) => {
                    const isItemCorrect = Boolean(item.correct ?? item.isCorrect);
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
                          {isItemCorrect
                            ? item.testCompetition
                              ? `верно (+${item.earnedPoints ?? 0} тест.)`
                              : `верно (+${item.earnedPoints ?? 0})`
                            : "неверно"}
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

export type ParticipantRatingTab = "gradebook" | "ctf" | "labs";

const isValidParticipantRatingTab = (value: string | null): value is ParticipantRatingTab =>
  value === "gradebook" || value === "ctf" || value === "labs";

const resolveInitialParticipantRatingTab = (
  initialTab?: ParticipantRatingTab,
): ParticipantRatingTab => {
  if (initialTab) return initialTab;
  if (typeof window !== "undefined") {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (isValidParticipantRatingTab(tabParam)) {
      return tabParam;
    }
  }
  return "gradebook";
};

const isCurrentUserRow = (
  row: LeaderboardRow,
  currentUser: { id?: string | null; studentId?: string | null; username?: string | null; email?: string | null } | null,
): boolean => {
  if (!currentUser) {
    return false;
  }
  const userStudentId = currentUser.studentId ?? null;
  if (row.studentId && userStudentId) {
    return row.studentId === userStudentId;
  }
  return Boolean(
    (currentUser.username && row.participant === currentUser.username) ||
      (currentUser.email && row.participant === currentUser.email),
  );
};

const ParticipantRatingPageContent = ({
  activeTab,
  onSelectTab,
  ctfParam,
  onChangeCtfParam,
}: {
  activeTab: ParticipantRatingTab;
  onSelectTab: (tab: ParticipantRatingTab) => void;
  ctfParam?: string | null;
  onChangeCtfParam?: (nextCtfId: string) => void;
}) => {
  const { push } = useToastStore();
  const { currentUser } = useAuthStore();
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>(ctfParam ?? "");
  const [adjustments, setAdjustments] = useState<ScoreAdjustmentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [competitionChecked, setCompetitionChecked] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [scrollToMePending, setScrollToMePending] = useState(false);
  const scoreboardRef = useRef<HTMLDivElement>(null);

  const ctfMetaLoadedRef = useRef(false);

  const handleSelectCompetition = useCallback(
    (nextId: string) => {
      setSelectedCompetitionId(nextId);
      onChangeCtfParam?.(nextId);
    },
    [onChangeCtfParam],
  );

  useEffect(() => {
    if (ctfParam !== undefined && ctfParam !== null && ctfParam !== selectedCompetitionId) {
      setSelectedCompetitionId(ctfParam);
    }
  }, [ctfParam, selectedCompetitionId]);

  useEffect(() => {
    if (activeTab !== "ctf" || ctfMetaLoadedRef.current) {
      return;
    }
    ctfMetaLoadedRef.current = true;

    void competitionsApi.getAll({ includeTasks: false })
      .then((comps) => {
        setCompetitions(comps);
        if (comps.length > 0) {
          if (ctfParam !== undefined && ctfParam !== null && ctfParam !== "") {
            const matched = comps.find((comp) => comp.id === ctfParam);
            if (matched) {
              setSelectedCompetitionId(matched.id);
              return;
            }
          }
          const now = new Date();
          const ratedComps = comps.filter((comp) => !comp.testMode);
          const defaultComp =
            ratedComps.find((comp) => getCompetitionWindowState(comp, now).isWindowOpen) ||
            ratedComps.find((comp) => comp.status === "active" || comp.status === "published") ||
            ratedComps[0] ||
            comps.find((comp) => getCompetitionWindowState(comp, now).isWindowOpen) ||
            comps.find((comp) => comp.status === "active" || comp.status === "published") ||
            comps[0];
          const nextDefault = defaultComp?.id || "";
          setSelectedCompetitionId((curr) => curr || nextDefault);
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
  }, [activeTab, ctfParam]);

  const selectedCompetition = useMemo(
    () => competitions.find((c) => c.id === selectedCompetitionId) ?? null,
    [competitions, selectedCompetitionId],
  );

  const leaderboardHidden = useMemo(() => {
    if (!selectedCompetitionId) {
      return false;
    }
    return Boolean(selectedCompetition?.leaderboardHidden);
  }, [selectedCompetition, selectedCompetitionId]);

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

  const availableGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const row of rows) {
      if (row.group) {
        groups.add(row.group);
      }
    }
    return Array.from(groups).sort((a, b) => a.localeCompare(b, "ru", { sensitivity: "base" }));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (groupFilter && row.group !== groupFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [row.fullName, row.participant, row.group]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [rows, searchQuery, groupFilter]);

  const myRow = useMemo(
    () => rows.find((row) => isCurrentUserRow(row, currentUser)) ?? null,
    [rows, currentUser],
  );

  const handleJumpToMyPosition = useCallback(() => {
    setSearchQuery("");
    setGroupFilter("");
    setScrollToMePending(true);
  }, []);

  useEffect(() => {
    if (!scrollToMePending || !myRow) {
      return;
    }
    const targetEl = scoreboardRef.current?.querySelector<HTMLElement>(".highlighted-row");
    if (targetEl && typeof targetEl.scrollIntoView === "function") {
      targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setScrollToMePending(false);
  }, [scrollToMePending, filteredRows, myRow]);

  const visibleAdjustments = useMemo(
    () =>
      selectedCompetitionId
        ? adjustments.filter((adj) => !adj.competitionId || adj.competitionId === selectedCompetitionId)
        : adjustments,
    [adjustments, selectedCompetitionId],
  );

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Разделы рейтинга"
        className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
      >
        <Button
          role="tab"
          aria-selected={activeTab === "gradebook"}
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("gradebook")}
        >
          Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === "ctf"}
          variant={activeTab === "ctf" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("ctf")}
        >
          Табло CTF и история корректировок
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === "labs"}
          variant={activeTab === "labs" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("labs")}
        >
          Лабораторные
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={false} />
      ) : activeTab === "labs" ? (
        <ParticipantLabsView />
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
                  onChange={(e) => handleSelectCompetition(e.target.value)}
                >
                  <option value="">Все соревнования (сумма баллов)</option>
                  {competitions.map((comp) => {
                    const statusText =
                      comp.status === "completed" || comp.status === "archived"
                        ? "Завершено"
                        : "Активно";
                    return (
                      <option key={comp.id} value={comp.id}>
                        {comp.title}
                        {comp.testMode ? " (тестовое)" : ""} [{statusText}] — {formatAudienceScopeLabel(comp)}
                      </option>
                    );
                  })}
                </select>
              </label>
            </Card>
          )}
          {selectedCompetition?.testMode && (
            <div
              role="status"
              className="rounded-sm border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
            >
              <strong>Тестовое CTF:</strong> показаны тренировочные результаты. Эти баллы условные и не учитываются в общем рейтинге, ведомости и играх.
            </div>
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
            <div ref={scoreboardRef} className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                <div className="min-w-0 flex-1 sm:max-w-xs">
                  <Input
                    label="Поиск участника"
                    placeholder="ФИО, логин или группа..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>
                <label className="ui-field min-w-0 sm:w-56">
                  <span className="ui-field__label">Группа</span>
                  <select
                    aria-label="Группа"
                    className="ui-input"
                    value={groupFilter}
                    onChange={(event) => setGroupFilter(event.target.value)}
                  >
                    <option value="">Все группы</option>
                    {availableGroups.map((group) => (
                      <option key={group} value={group}>
                        {group}
                      </option>
                    ))}
                  </select>
                </label>
                {myRow && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full sm:w-auto"
                    onClick={handleJumpToMyPosition}
                  >
                    Моя позиция (#{myRow.place})
                  </Button>
                )}
              </div>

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
                rows={filteredRows}
                getRowKey={(row) => row.studentId ?? row.participant}
                rowClassName={(row) => (isCurrentUserRow(row, currentUser) ? "highlighted-row" : "")}
              />
            </div>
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
              getRowKey={(row) => row.id}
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

const ParticipantRatingPageWithRouter = ({
  initialTab,
}: {
  initialTab?: ParticipantRatingTab;
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const ctfParam = searchParams.get("ctf");
  const activeTab: ParticipantRatingTab = isValidParticipantRatingTab(tabParam)
    ? tabParam
    : (initialTab ?? "gradebook");

  const handleSelectTab = (nextTab: ParticipantRatingTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", nextTab);
        return next;
      },
      { replace: true },
    );
  };

  const handleChangeCtfParam = (nextCtfId: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextCtfId) {
          next.set("ctf", nextCtfId);
        } else {
          next.delete("ctf");
        }
        return next;
      },
      { replace: true },
    );
  };

  return (
    <ParticipantRatingPageContent
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      ctfParam={ctfParam}
      onChangeCtfParam={handleChangeCtfParam}
    />
  );
};

const ParticipantRatingPageStandalone = ({
  initialTab,
}: {
  initialTab?: ParticipantRatingTab;
}) => {
  const [activeTab, setActiveTab] = useState<ParticipantRatingTab>(() =>
    resolveInitialParticipantRatingTab(initialTab),
  );
  return <ParticipantRatingPageContent activeTab={activeTab} onSelectTab={setActiveTab} />;
};

export const ParticipantRatingPage = ({
  initialTab,
}: {
  initialTab?: ParticipantRatingTab;
} = {}) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <ParticipantRatingPageWithRouter initialTab={initialTab} />;
  }
  return <ParticipantRatingPageStandalone initialTab={initialTab} />;
};

export const PromoCodePage = () => {
  return <ParticipantPromoCodesView />;
};

export const ParticipantLabsPage = () => <ParticipantRatingPage initialTab="labs" />;


