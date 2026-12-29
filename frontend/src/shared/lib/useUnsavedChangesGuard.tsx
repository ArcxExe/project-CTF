import { useContext, useEffect } from "react";
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker } from "react-router-dom";

const DEFAULT_MESSAGE = "Есть несохранённые изменения. Покинуть страницу без сохранения?";

/**
 * Blocks in-app navigation when rendered inside a Data Router (createBrowserRouter).
 * Rendered conditionally only when DataRouterContext exists so unit tests using
 * MemoryRouter never throw "useBlocker must be used within a data router".
 */
function DataRouterNavigationBlocker({ isDirty, message }: { isDirty: boolean; message: string }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    const confirmed = window.confirm(message);
    if (confirmed) {
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker, message]);

  return null;
}

/**
 * Warns users about unsaved changes on tab close/refresh (beforeunload).
 * For SPA route transitions inside a Data Router, render <UnsavedChangesGuard />.
 */
export function useUnsavedChangesGuard(isDirty: boolean, message = DEFAULT_MESSAGE): void {
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, message]);
}

export function UnsavedChangesGuard({ isDirty, message = DEFAULT_MESSAGE }: { isDirty: boolean; message?: string }) {
  const dataRouterContext = useContext(DataRouterContext);
  useUnsavedChangesGuard(isDirty, message);

  if (!dataRouterContext) {
    return null;
  }
  return <DataRouterNavigationBlocker isDirty={isDirty} message={message} />;
}
