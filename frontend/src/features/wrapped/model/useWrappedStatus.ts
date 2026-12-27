import { useCallback, useEffect, useRef, useState } from "react";
import { wrappedApi, type WrappedStatus } from "@/shared/api/services/wrapped";

const FALLBACK_UNAVAILABLE_STATUS: WrappedStatus = {
  available: false,
  showBanner: false,
  periodTitle: "",
  telegramLinked: false,
};

export interface UseWrappedStatusResult {
  status: WrappedStatus | null;
  isLoading: boolean;
  refresh: () => Promise<void>;
}

/**
 * Fetches current CTF Wrapped availability and banner status for the authenticated student.
 * Fails silently with `{ available: false }` so navigation and dashboard chrome never error on background checks.
 */
export function useWrappedStatus(enabled = true): UseWrappedStatusResult {
  const [status, setStatus] = useState<WrappedStatus | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) {
      if (mountedRef.current) {
        setStatus(null);
        setIsLoading(false);
      }
      return;
    }

    const requestSeq = ++requestSeqRef.current;
    if (mountedRef.current) {
      setIsLoading(true);
    }

    try {
      const nextStatus = await wrappedApi.getStatus();
      if (mountedRef.current && requestSeq === requestSeqRef.current) {
        setStatus(nextStatus);
      }
    } catch {
      if (mountedRef.current && requestSeq === requestSeqRef.current) {
        setStatus(FALLBACK_UNAVAILABLE_STATUS);
      }
    } finally {
      if (mountedRef.current && requestSeq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    status,
    isLoading,
    refresh,
  };
}
