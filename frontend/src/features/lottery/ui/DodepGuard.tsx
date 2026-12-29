import { Link, Outlet, useLocation } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { useDodepAccess } from "../model/useDodepAccess";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";

export function DodepGuard() {
  const { pathname, hash } = useLocation();
  return <AccessCheck key={pathname + hash} />;
}

function AccessCheck() {
  const { status, checking, check } = useDodepAccess();

  if (status === "loading") return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 p-5 text-amber-50" data-theme="dark">
      <Loader label="Проверяем доступ к Додепу…" />
    </main>
  );
  if (status === "open") return <Outlet />;
  return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 p-5 text-center text-amber-50">
      <section className="max-w-md space-y-5 rounded-2xl border border-amber-300/40 bg-black/20 p-8">
        <LockKeyhole className="mx-auto text-amber-300" size={36} aria-hidden />
        <h1 className="text-2xl font-bold">
          {status === "closed" ? "Додеп закрыт преподавателем" : "Не удалось проверить доступ к Додепу"}
        </h1>
        <p>{status === "closed" ? "Меню и все игры временно недоступны." : "Проверьте соединение и попробуйте снова."}</p>
        <div className="flex flex-wrap items-center justify-center gap-5">
          <Link className="font-medium text-amber-200 underline" to="/participant/dashboard">На платформу</Link>
          <Button variant="secondary" disabled={checking} onClick={check}>
            {checking ? "Проверяем…" : "Проверить снова"}
          </Button>
        </div>
      </section>
    </main>
  );
}
