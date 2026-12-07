import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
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
    <div className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-8 sm:px-6">
      <div className="w-full max-w-[440px]">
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
              Вход в платформу
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Введите email или имя пользователя и пароль для входа в систему.
            </p>
          </div>

          <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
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
            <Button type="submit" fullWidth disabled={isLoading} className="mt-1">
              {isLoading ? "Входим..." : "Войти"}
            </Button>
          </form>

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
