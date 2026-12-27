import { useContext, useMemo } from "react";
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
