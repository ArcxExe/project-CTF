import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/features/auth/model/authStore";
import { ApiError } from "@/shared/api/client";
import { play, type Command, type Game } from "./duel";

export function useDuel() {
  const user = useAuthStore(s => s.currentUser?.id);
  const [game, setGame] = useState<Game>();
  const [raised, setRaised] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ action: Command; stale: boolean; forbidden?: boolean; message?: string }>();
  const request = useRef<AbortController>();
  const cursor = useRef<string>();
  const queue = useRef<Game[]>([]);

  useEffect(() => () => {
    request.current?.abort();
    request.current = undefined;
  }, []);

  useEffect(() => {
    if (!game?.ms) return;
    const timer = window.setTimeout(() => setGame(queue.current.shift()), game.ms);
    return () => window.clearTimeout(timer);
  }, [game]);

  async function send(action: Command) {
    if (!user || request.current || game?.ms) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(undefined);
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const result = await play(user, action === "start" ? undefined : cursor.current, action, controller.signal);
      if (request.current !== controller) return;
      if (!result?.cursor || !result.frames?.length) throw new Error("Нет ответа дуэли");
      cursor.current = result.cursor;
      const [first, ...rest] = result.frames;
      queue.current = rest;
      setRaised(false);
      setGame(first);
    } catch (error) {
      if (request.current === controller) {
        const apiError = error instanceof ApiError ? error : undefined;
        setFailure({
          action,
          stale: apiError?.status === 409,
          forbidden: apiError?.status === 403,
          message: apiError && apiError.status !== 409 ? apiError.message : undefined,
        });
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = undefined;
        setPending(false);
      }
    }
  }

  return { game, raised, setRaised, pending, failure, send };
}
