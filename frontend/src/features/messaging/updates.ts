import { createContext, useEffect, useState } from "react";
import { authTokenStorage, connectSseStream } from "@/shared/api/client";
import { request } from "./model";

export const Revision = createContext(0);
export function refreshChat() {
  window.dispatchEvent(new Event("chat:refresh"));
}

// One stream per signed-in layout, also while the messenger is closed.
export function useChatUpdates(user?: string) {
  const [unread, setUnread] = useState(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setUnread(0);
    if (!user || !authTokenStorage.get()) return;
    let version = 0;
    let timer: number;
    let fallbackTimer: number | undefined;
    const refresh = () => {
      const current = ++version;
      setRevision(n => n + 1);
      request<number>("/unread").then(n => {
        if (current === version) setUnread(n);
      }).catch(() => {});
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 100);
    };
    const setPollInterval = (ms: number) => {
      window.clearInterval(fallbackTimer);
      fallbackTimer = window.setInterval(() => {
        if (!document.hidden) refresh();
      }, ms);
    };
    window.addEventListener("chat:refresh", schedule);
    window.addEventListener("focus", schedule);
    const close = typeof EventSource === "undefined" ? undefined :
      connectSseStream("/api/messages/events", {
        events: {
          refresh: () => {
            setPollInterval(60000);
            schedule();
          },
          notifications: () => {
            window.dispatchEvent(new Event("notifications:refresh"));
          },
        },
        onFallback: () => setPollInterval(10000),
      });
    setPollInterval(close ? 60000 : 10000);
    refresh();
    return () => {
      ++version;
      close?.();
      window.clearInterval(fallbackTimer);
      window.clearTimeout(timer);
      window.removeEventListener("chat:refresh", schedule);
      window.removeEventListener("focus", schedule);
    };
  }, [user]);
  return { unread, revision };
}
