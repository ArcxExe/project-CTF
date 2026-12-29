import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import type { PropsWithChildren } from "react";
import type { Role } from "@/shared/types/common";
import { authTokenStorage } from "@/shared/api/client";
import { useAuthStore } from "@/features/auth/model/authStore";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";

interface RoleGuardProps extends PropsWithChildren {
  allowedRoles: Role[];
}

const SessionRestoreErrorState = ({
  message,
  onRetry,
  onLogout,
}: {
  message: string;
  onRetry: () => void;
  onLogout: () => void;
}) => (
  <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-8">
    <Card className="w-full max-w-md">
      <div className="space-y-4 text-center">
        <div
          className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-sm bg-warning/15 text-warning"
          aria-hidden="true"
        >
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-bold tracking-tight text-foreground">
            Не удалось проверить сессию
          </h3>
          <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
        </div>
        <div className="flex flex-col gap-2 pt-1 sm:flex-row">
          <Button onClick={onRetry} className="flex-1">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Повторить подключение
          </Button>
          <Button variant="secondary" onClick={onLogout} className="flex-1">
            Войти заново
          </Button>
        </div>
      </div>
    </Card>
  </div>
);

export const RoleGuard = ({ allowedRoles, children }: RoleGuardProps) => {
  const {
    currentUser,
    isAuthenticated,
    isLoading,
    isSessionHydrated,
    sessionRestoreError,
    isManualLogout,
    restoreSession,
    logout,
  } = useAuthStore();
  const location = useLocation();

  useEffect(() => {
    if (!isSessionHydrated) {
      void restoreSession();
    }
  }, [isSessionHydrated, restoreSession]);

  if (!isSessionHydrated || isLoading) {
    return <Loader label="Проверяем доступ..." />;
  }

  if (sessionRestoreError && authTokenStorage.get()) {
    return (
      <SessionRestoreErrorState
        message={sessionRestoreError}
        onRetry={() => void restoreSession(true)}
        onLogout={logout}
      />
    );
  }

  if (!currentUser || !isAuthenticated) {
    const currentPath = `${location.pathname}${location.search}`;
    const shouldPreserveReturnTo =
      !isManualLogout &&
      location.pathname !== "/" &&
      location.pathname !== "/login" &&
      location.pathname !== "/register";
    const loginTarget = shouldPreserveReturnTo
      ? `/login?returnTo=${encodeURIComponent(currentPath)}`
      : "/login";
    return <Navigate to={loginTarget} replace />;
  }

  if (!allowedRoles.includes(currentUser.role)) {
    const fallback = currentUser.role === "admin" ? "/admin/dashboard" : "/participant/dashboard";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
};

export const RoleRedirect = () => {
  const {
    currentUser,
    isAuthenticated,
    isLoading,
    isSessionHydrated,
    sessionRestoreError,
    restoreSession,
    logout,
  } = useAuthStore();

  useEffect(() => {
    if (!isSessionHydrated) {
      void restoreSession();
    }
  }, [isSessionHydrated, restoreSession]);

  if (!isSessionHydrated || isLoading) {
    return <Loader label="Проверяем сессию..." />;
  }

  if (sessionRestoreError && authTokenStorage.get()) {
    return (
      <SessionRestoreErrorState
        message={sessionRestoreError}
        onRetry={() => void restoreSession(true)}
        onLogout={logout}
      />
    );
  }

  if (!currentUser || !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <Navigate
      to={currentUser.role === "admin" ? "/admin/dashboard" : "/participant/dashboard"}
      replace
    />
  );
};
