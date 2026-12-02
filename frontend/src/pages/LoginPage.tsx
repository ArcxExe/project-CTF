import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuthStore } from "@/features/auth/model/authStore";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { authTokenStorage } from "@/shared/api/client";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import "./pages.css";

export const LoginPage = () => {
  const { currentUser, isAuthenticated, login, isLoading, isSessionHydrated, restoreSession } =
    useAuthStore();
  const { push } = useToastStore();
  const [identifier, setIdentifier] = useState("");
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
    <div className="auth-page">
      <Card className="auth-card">
        <div className="page-stack">
          <div>
            <h1>Вход в платформу</h1>
            <p className="muted">
              Введите email или имя пользователя и пароль для входа в систему.
            </p>
          </div>

          <form className="page-stack" onSubmit={handleSubmit}>
            <Input
              label="Email или имя пользователя"
              placeholder="name@example.com или username"
              type="text"
              maxLength={150}
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
            <Input
              label="Пароль"
              type="password"
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button type="submit" fullWidth disabled={isLoading}>
              {isLoading ? "Входим..." : "Войти"}
            </Button>
          </form>

          <p className="auth-switch">
            Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
          </p>
        </div>
      </Card>
    </div>
  );
};
