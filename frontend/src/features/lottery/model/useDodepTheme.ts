import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/shared/api/client";
import { dodepApi, type DodepTheme } from "@/shared/api/services/dodep";

export function useDodepTheme(user?: string) {
  const [theme, setTheme] = useState<DodepTheme | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ controller: AbortController; writing: boolean }>();
  const retry = useRef<DodepTheme>();

  const sync = useCallback(async (change?: DodepTheme) => {
    if (!user || pending.current?.writing) return;
    pending.current?.controller.abort();
    const write = change ?? retry.current;
    const controller = new AbortController();
    pending.current = { controller, writing: !!write };
    setSaving(!!write);
    setError("");
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const result = await dodepApi.theme(user, controller.signal, write);
      if (pending.current?.controller !== controller) return;
      setTheme(result);
      retry.current = undefined;
    } catch (err) {
      if (pending.current?.controller !== controller) return;
      retry.current = err instanceof ApiError && err.status === 403 ? undefined : write;
      setError(write ? "Не удалось сохранить тему в аккаунте." : "Не удалось загрузить тему аккаунта.");
    } finally {
      clearTimeout(timeout);
      if (pending.current?.controller === controller) {
        pending.current = undefined;
        setSaving(false);
      }
    }
  }, [user]);

  useEffect(() => () => {
    // Let an in-flight account save finish when the player leaves the lobby.
    if (!pending.current?.writing) pending.current?.controller.abort();
    pending.current = undefined;
  }, []);

  const refresh = useCallback(() => { void sync(); }, [sync]);
  const select = (value: DodepTheme) => { void sync(value); };
  return { theme, saving, error, refresh, select };
}
