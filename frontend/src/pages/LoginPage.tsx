import { useEffect, useState } from "react";
import { AlertCircle, Eye, EyeOff, Info } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { SeasonalBrandIcon } from "@/features/seasonal/ui/SeasonalBrandIcon";
import { SeasonalToggle } from "@/features/seasonal/ui/SeasonalToggle";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
import { authTokenStorage } from "@/shared/api/client";
import type { Role } from "@/shared/types/common";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import "./pages.css";

export function resolvePostLoginRedirect(
  returnTo: string | null | undefined,
  role: Role,
): string {
  const defaultTarget = role === "admin" ? "/admin/dashboard" : "/participant/dashboard";
  if (!returnTo) {
    return defaultTarget;
  }
  const trimmed = returnTo.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return defaultTarget;
  }
  const rolePrefix = role === "admin" ? "/admin" : "/participant";
  if (
    trimmed === rolePrefix ||
    trimmed.startsWith(`${rolePrefix}/`) ||
    trimmed.startsWith(`${rolePrefix}?`)
  ) {
    return trimmed;
  }
  return defaultTarget;
}

export const LoginPage = () => {
  const {
    currentUser,
    isAuthenticated,
    login,
    isLoading,
    isSessionHydrated,
    sessionRestoreError,
    pendingReturnTo,
    restoreSession,
    clearPendingReturnTo,
  } = useAuthStore();
  const { push } = useToastStore();
  const [searchParams] = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const hasStoredToken = Boolean(authTokenStorage.get());

  useEffect(() => {
    document.title = "Вход — CTF Платформа";
  }, []);

  useEffect(() => {
    if (!isSessionHydrated && hasStoredToken) {
      void restoreSession();
    }
  }, [hasStoredToken, isSessionHydrated, restoreSession]);

  useEffect(() => {
    if (currentUser && isAuthenticated && pendingReturnTo) {
      clearPendingReturnTo();
    }
  }, [clearPendingReturnTo, currentUser, isAuthenticated, pendingReturnTo]);

  if (!isSessionHydrated && hasStoredToken) {
    return <Loader label="Проверяем сессию..." />;
  }

  if (currentUser && isAuthenticated) {
    const requestedReturnTo = searchParams.get("returnTo") ?? pendingReturnTo;
    const target = resolvePostLoginRedirect(requestedReturnTo, currentUser.role);
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    try {
      await login({ email: identifier, password });
      push({ title: "Вход выполнен", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось войти",
        variant: "error",
      });
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-8 sm:px-6">
      <div className="w-full max-w-[440px]">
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
              Вход в платформу
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Введите email или имя пользователя и пароль для входа в систему.
            </p>
          </div>

          {sessionRestoreError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-sm border border-danger/40 bg-danger/10 px-3.5 py-3 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 leading-snug">{sessionRestoreError}</span>
            </div>
          )}

          <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
            <Input
              label="Email или имя пользователя"
              placeholder="name@example.com или логин"
              type="text"
              autoComplete="username"
              required
              maxLength={150}
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
            <div className="ui-field">
              <label htmlFor="login-password" className="ui-field__label">
                Пароль
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  maxLength={72}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="ui-input pr-10"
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
            </div>
            <Button type="submit" fullWidth disabled={isLoading} className="mt-1">
              {isLoading ? "Входим..." : "Войти"}
            </Button>
          </form>

          <div
            role="note"
            className="mt-4 flex items-start gap-2.5 rounded-sm border border-border bg-muted px-3.5 py-3 text-xs leading-relaxed text-muted-foreground"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">Забыли пароль?</div>
              <p className="m-0">
                Самостоятельный сброс пароля отключён. Обратитесь к преподавателю и сообщите свой
                логин и учебную группу, чтобы получить временный пароль.
              </p>
            </div>
          </div>

          <p className="mt-5 border-t border-border pt-4 text-center text-sm text-muted-foreground">
            Нет аккаунта?{" "}
            <Link to="/register" className="font-semibold text-primary hover:underline">
              Зарегистрироваться
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
};
