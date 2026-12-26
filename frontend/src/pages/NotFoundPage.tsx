import { useEffect } from "react";
import { ArrowLeft, SearchX } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/features/auth/model/authStore";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import "./pages.css";

export const NotFoundPage = () => {
  const { currentUser, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "Страница не найдена — CTF Платформа";
  }, []);

  const homePath =
    isAuthenticated && currentUser
      ? currentUser.role === "admin"
        ? "/admin/dashboard"
        : "/participant/dashboard"
      : "/login";

  const homeLabel =
    isAuthenticated && currentUser ? "На главную" : "На страницу входа";

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-8 sm:px-6">
      <Card className="w-full max-w-[440px] p-5 text-center sm:p-7">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Страница не найдена
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Запрошенный адрес не существует или был перемещён.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Назад</span>
          </Button>
          <Link to={homePath} className="w-full sm:w-auto">
            <Button fullWidth>{homeLabel}</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
};
