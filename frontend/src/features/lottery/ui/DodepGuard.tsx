import { useEffect } from "react";
import { Link, Outlet, useLocation, useOutletContext } from "react-router-dom";
import { useAuthStore } from "@/features/auth/model/authStore";
import { LockKeyhole } from "lucide-react";
import { useDodepAccess } from "../model/useDodepAccess";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";
import { useDodepTheme } from "../model/useDodepTheme";
import "./night.css";

type Reward = ReturnType<typeof useDodepTheme>;

export function useDodepReward() {
  return useOutletContext<Reward | null>();
}

export function DodepGuard() {
  const user = useAuthStore(state => state.currentUser?.id);
  return <DodepTheme key={user} user={user} />;
}

function DodepTheme({ user }: { user?: string }) {
  const { pathname, hash } = useLocation();
  const reward = useDodepTheme(user);
  return <div className={reward.theme === "night" ? "dodep-night" : undefined} style={{ display: "contents" }}>
    <AccessCheck key={pathname + hash} reward={reward} />
  </div>;
}

function AccessCheck({ reward }: { reward: Reward }) {
  const { status, checking, check } = useDodepAccess();
  const { refresh } = reward;
  useEffect(() => {
    if (status !== "open") return;
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [status, refresh]);

  if (status === "loading") return (
    <main className="grid min-h-screen place-items-center bg-emerald-950 p-5 text-amber-50" data-theme="dark">
      <Loader label="Проверяем доступ к Додепу…" />
    </main>
  );
  if (status === "open") return <>
    <Outlet context={reward} />
    {reward.error && <div className="dodep-theme-error" role="alert">
      {reward.error} <button onClick={refresh}>Повторить</button>
    </div>}
  </>;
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
