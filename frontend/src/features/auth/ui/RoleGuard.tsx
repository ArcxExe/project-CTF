import { useEffect } from "react";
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
  <div className="auth-page">
    <Card className="auth-card">
      <div className="page-stack">
        <h3>Не удалось проверить сессию</h3>
        <p className="muted">{message}</p>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <Button onClick={onRetry}>Повторить подключение</Button>
          <Button variant="secondary" onClick={onLogout}>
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
