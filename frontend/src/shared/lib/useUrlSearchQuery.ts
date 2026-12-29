import { useCallback, useContext, useMemo, useState } from "react";
import { UNSAFE_LocationContext as LocationContext } from "react-router-dom";

/**
 * Safely reads a URL query parameter inside a React Router tree and returns ""
 * when rendered outside any Router (for example in isolated unit tests).
 */
export const useUrlSearchQuery = (paramName = "search"): string => {
  const context = useContext(LocationContext);
  const search = context?.location?.search ?? "";

  return useMemo(() => {
    if (!search) return "";
    return new URLSearchParams(search).get(paramName) ?? "";
  }, [paramName, search]);
};

/**
 * Syncs a string filter/sort parameter with window.location.search via replaceState
 * without triggering router navigation loops. Falls back to local state outside a Router.
 */
export function useUrlQueryState(
  paramName: string,
  defaultValue = "",
): [string, (nextValue: string) => void] {
  const context = useContext(LocationContext);
  const routerSearch = context?.location?.search;

  const [value, setValue] = useState<string>(() => {
    const rawSearch = routerSearch ?? (typeof window !== "undefined" ? window.location.search : "");
    if (!rawSearch) return defaultValue;
    return new URLSearchParams(rawSearch).get(paramName) ?? defaultValue;
  });

  const setSyncedValue = useCallback(
    (nextValue: string) => {
      setValue(nextValue);
      if (typeof window === "undefined" || !window.history?.replaceState) {
        return;
      }
      try {
        const url = new URL(window.location.href);
        if (!nextValue || nextValue === defaultValue) {
          url.searchParams.delete(paramName);
        } else {
          url.searchParams.set(paramName, nextValue);
        }
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // Ignore History API errors in constrained test environments.
      }
    },
    [defaultValue, paramName],
  );

  return [value, setSyncedValue];
}
