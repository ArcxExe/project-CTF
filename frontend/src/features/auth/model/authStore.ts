import { create } from "zustand";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { ApiError, authTokenStorage, clearQuizAnswerDrafts, onUnauthorized } from "@/shared/api/client";
import { authApi, type RegisterPayload } from "@/shared/api/services/auth";
import type { AuthPayload, User } from "@/shared/types/user";

export const SESSION_EXPIRED_MESSAGE = "Сессия истекла. Войдите снова.";
const SESSION_EXPIRED_TOAST_COOLDOWN_MS = 4000;

let lastSessionExpiredToastAt = 0;

export function resetSessionExpiredToastGuard(): void {
  lastSessionExpiredToastAt = 0;
}

function isAuthPagePath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/register";
}

function captureReturnToFromWindow(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const { pathname, search } = window.location;
  if (!pathname || pathname === "/" || isAuthPagePath(pathname)) {
    return null;
  }
  return `${pathname}${search}`;
}

interface AuthState {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionHydrated: boolean;
  sessionRestoreError: string | null;
  pendingReturnTo: string | null;
  isManualLogout: boolean;
  login: (payload: AuthPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
  restoreSession: (force?: boolean) => Promise<void>;
  clearPendingReturnTo: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  isAuthenticated: false,
  isLoading: false,
  isSessionHydrated: false,
  sessionRestoreError: null,
  pendingReturnTo: null,
  isManualLogout: false,

  login: async (payload) => {
    set({ isLoading: true, sessionRestoreError: null, isManualLogout: false });
    try {
      const session = await authApi.login(payload);
      set({
        currentUser: session.user,
        isAuthenticated: true,
        isLoading: false,
        isSessionHydrated: true,
        sessionRestoreError: null,
        isManualLogout: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  register: async (payload) => {
    set({ isLoading: true, sessionRestoreError: null, isManualLogout: false });
    try {
      const session = await authApi.register(payload);
      set({
        currentUser: session.user,
        isAuthenticated: true,
        isLoading: false,
        isSessionHydrated: true,
        sessionRestoreError: null,
        pendingReturnTo: null,
        isManualLogout: false,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  logout: () => {
    void authApi.logout().catch(() => {
      // Server may already have cleared the session; client state is wiped synchronously.
    });
    authTokenStorage.clear();
    clearQuizAnswerDrafts();
    set({
      currentUser: null,
      isAuthenticated: false,
      isSessionHydrated: true,
      sessionRestoreError: null,
      pendingReturnTo: null,
      isManualLogout: true,
    });
  },

  clearPendingReturnTo: () => {
    set({ pendingReturnTo: null });
  },

  restoreSession: async (force = false) => {
    const { isSessionHydrated, isLoading } = get();
    if (isLoading || (isSessionHydrated && !force)) {
      return;
    }

    set({ isLoading: true, sessionRestoreError: null });

    try {
      if (!authTokenStorage.get()) {
        set({ currentUser: null, isAuthenticated: false, sessionRestoreError: null });
        return;
      }

      const user = await authApi.getCurrentUser();
      set({ currentUser: user, isAuthenticated: true, sessionRestoreError: null });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        authTokenStorage.clear();
        clearQuizAnswerDrafts();
        set({ currentUser: null, isAuthenticated: false, sessionRestoreError: null });
      } else {
        set({
          currentUser: null,
          isAuthenticated: false,
          sessionRestoreError:
            error instanceof Error
              ? error.message
              : "Сервер временно недоступен. Проверьте подключение и повторите попытку.",
        });
      }
    } finally {
      set({ isLoading: false, isSessionHydrated: true });
    }
  },
}));

onUnauthorized(() => {
  const returnTo = captureReturnToFromWindow();

  useAuthStore.setState({
    currentUser: null,
    isAuthenticated: false,
    isSessionHydrated: true,
    sessionRestoreError: null,
    pendingReturnTo: returnTo,
    isManualLogout: false,
  });

  if (typeof window === "undefined" || isAuthPagePath(window.location.pathname)) {
    return;
  }

  const now = Date.now();
  const hasVisibleExpiredToast = useToastStore
    .getState()
    .items.some((item) => item.title === SESSION_EXPIRED_MESSAGE);

  if (!hasVisibleExpiredToast && now - lastSessionExpiredToastAt >= SESSION_EXPIRED_TOAST_COOLDOWN_MS) {
    lastSessionExpiredToastAt = now;
    useToastStore.getState().push({
      title: SESSION_EXPIRED_MESSAGE,
      variant: "error",
    });
  }
});
