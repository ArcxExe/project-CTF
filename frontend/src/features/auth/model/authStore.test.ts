import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, QUIZ_DRAFT_STORAGE_PREFIX } from "@/shared/api/client";
import { authApi } from "@/shared/api/services/auth";
import { useAuthStore } from "./authStore";

function clearCookies(): void {
  document.cookie = "ctf_session=; Max-Age=0; path=/";
  document.cookie = "ctf_csrf=; Max-Age=0; path=/";
}

describe("useAuthStore.restoreSession", () => {
  beforeEach(() => {
    clearCookies();
    localStorage.clear();
    document.cookie = "ctf_session=1; path=/";
    document.cookie = "ctf_csrf=csrf-token-123; path=/";
    localStorage.setItem(`${QUIZ_DRAFT_STORAGE_PREFIX}quiz-1`, JSON.stringify({ q1: "a" }));
    useAuthStore.setState({
      currentUser: null,
      isAuthenticated: false,
      isLoading: false,
      isSessionHydrated: false,
      sessionRestoreError: null,
    });
  });

  afterEach(() => {
    clearCookies();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("keeps session cookies and quiz drafts when restoreSession receives 403", async () => {
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError("CSRF validation failed", 403),
    );

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isSessionHydrated).toBe(true);
    expect(state.isLoading).toBe(false);
    expect(state.sessionRestoreError).toBe("CSRF validation failed");
    expect(document.cookie).toContain("ctf_session=1");
    expect(document.cookie).toContain("ctf_csrf=csrf-token-123");
    expect(localStorage.getItem(`${QUIZ_DRAFT_STORAGE_PREFIX}quiz-1`)).not.toBeNull();
  });

  it("clears session cookies and quiz drafts when restoreSession receives 401", async () => {
    vi.spyOn(authApi, "getCurrentUser").mockRejectedValue(
      new ApiError("Unauthorized", 401),
    );

    await useAuthStore.getState().restoreSession();

    const state = useAuthStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.isSessionHydrated).toBe(true);
    expect(state.isLoading).toBe(false);
    expect(state.sessionRestoreError).toBeNull();
    expect(document.cookie).not.toContain("ctf_session=");
    expect(document.cookie).not.toContain("ctf_csrf=");
    expect(localStorage.getItem(`${QUIZ_DRAFT_STORAGE_PREFIX}quiz-1`)).toBeNull();
  });
});
