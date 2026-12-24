import { useEffect } from "react";
import { DODEP_DISABLED_EVENT } from "@/shared/api/client";
import { dodepApi } from "@/shared/api/services/dodep";
import { useAccessPoll } from "./useAccessPoll";

export function useDodepAccess() {
  const { data, error, checking, check, replace } = useAccessPoll(dodepApi.status);
  useEffect(() => {
    const close = () => replace({ enabled: false });
    window.addEventListener(DODEP_DISABLED_EVENT, close);
    return () => window.removeEventListener(DODEP_DISABLED_EVENT, close);
  }, [replace]);

  // Keep an active game mounted on transient errors. The server checks every move.
  const status = data ? (data.enabled ? "open" : "closed") : (error ? "error" : "loading");
  return { status, checking, check };
}
