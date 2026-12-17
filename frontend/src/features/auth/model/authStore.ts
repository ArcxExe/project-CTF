import { create } from "zustand";
import { ApiError, authTokenStorage, clearQuizAnswerDrafts, onUnauthorized } from "@/shared/api/client";
import { authApi, type RegisterPayload } from "@/shared/api/services/auth";
import type { AuthPayload, User } from "@/shared/types/user";

interface AuthState {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionHydrated: boolean;
  sessionRestoreError: string | null;
  login: (payload: AuthPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
  restoreSession: (force?: boolean) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  isAuthenticated: false,
  isLoading: false,
  isSessionHydrated: false,
  sessionRestoreError: null,

  login: async (payload) => {
    set({ isLoading: true, sessionRestoreError: null });
    try {
      const session = await authApi.login(payload);
      set({
        currentUser: session.user,
        isAuthenticated: true,
        isLoading: false,
        isSessionHydrated: true,
        sessionRestoreError: null,
      });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  register: async (payload) => {
    set({ isLoading: true, sessionRestoreError: null });
    try {
      const session = await authApi.register(payload);
      set({
        currentUser: session.user,
        isAuthenticated: true,
        isLoading: false,
        isSessionHydrated: true,
        sessionRestoreError: null,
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
    });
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
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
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
  useAuthStore.setState({
    currentUser: null,
    isAuthenticated: false,
    isSessionHydrated: true,
    sessionRestoreError: null,
  });
});
