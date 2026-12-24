import { useCallback, useEffect, useRef, useState } from "react";

type Request<T> = (signal: AbortSignal) => Promise<T>;

// Only one request may publish a result. A teacher's change takes priority over a read.
export function useAccessPoll<T>(read: Request<T>, enabled = true, interval = 15000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const pending = useRef<{ controller: AbortController; timer: number; writing: boolean }>();

  const cancel = useCallback(() => {
    const request = pending.current;
    if (!request) return;
    pending.current = undefined;
    clearTimeout(request.timer);
    request.controller.abort();
    setChecking(false);
  }, []);

  const replace = useCallback((value: T) => {
    cancel();
    setData(value);
    setError(false);
    setSaving(false);
    setChecking(false);
  }, [cancel]);

  const run = useCallback(async (write?: Request<T>) => {
    if (!enabled || pending.current?.writing) return;
    if (!write && (document.hidden || pending.current)) return;
    cancel();
    const controller = new AbortController();
    const fail = () => {
      if (controller.signal.aborted) return;
      cancel();
      setError(true);
      setSaving(false);
      setChecking(false);
    };
    pending.current = { controller, writing: !!write, timer: window.setTimeout(fail, 10000) };
    if (write) setSaving(true);
    else setChecking(true);
    try {
      const value = await (write ?? read)(controller.signal);
      if (pending.current?.controller !== controller) return;
      clearTimeout(pending.current.timer);
      pending.current = undefined;
      setData(value);
      setError(false);
      setSaving(false);
      setChecking(false);
    } catch {
      fail();
    }
  }, [cancel, enabled, read]);

  const check = useCallback(() => { void run(); }, [run]);

  useEffect(() => {
    if (!enabled) return;
    const visibility = () => {
      if (!document.hidden) check();
      else if (!pending.current?.writing) cancel();
    };
    check();
    const timer = window.setInterval(check, interval);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancel();
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [cancel, check, enabled, interval]);

  return { data, error, saving, checking, check, replace, update: run };
}
