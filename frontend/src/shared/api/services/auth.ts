import { ApiError, apiRequest, authTokenStorage } from "@/shared/api/client";
import type { Role } from "@/shared/types/common";
import type { AuthPayload, BackendRole, User, UserStatus } from "@/shared/types/user";

/** Matches backend AuthResponse record (auth/dto/AuthResponse.java) */
interface BackendAuthResponse {
  accessToken: string;
  tokenType: string;
  expiresInMillis: number;
  userId: string;
  email: string;
  username?: string;
  role: BackendRole;
}

/** Matches /api/users/me response (users/dto/UserResponse.java) */
interface BackendUserResponse {
  id: string;
  email: string;
  username: string;
  fullName?: string;
  role: BackendRole;
  status: "ACTIVE" | "BLOCKED" | "PENDING_VERIFICATION";
}

export interface AuthSession {
  token: string;
  user: User;
}

export interface RegisterPayload extends AuthPayload {
  studentCode: string;
  username?: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

/**
 * Backend roles → frontend roles mapping.
 * ADMIN and INSTRUCTOR both map to "admin" (full access).
 * STUDENT and USER both map to "participant" (limited access).
 */
const roleMap: Record<BackendRole, Role> = {
  ADMIN: "admin",
  INSTRUCTOR: "admin",
  STUDENT: "participant",
  USER: "participant",
};

const statusMap: Record<BackendUserResponse["status"], UserStatus> = {
  ACTIVE: "active",
  BLOCKED: "blocked",
  PENDING_VERIFICATION: "pending_verification",
};

const toUser = (response: BackendUserResponse): User => ({
  id: response.id,
  fullName: response.fullName ?? response.username ?? response.email,
  username: response.username,
  email: response.email,
  role: roleMap[response.role],
  backendRole: response.role,
  isBlocked: response.status === "BLOCKED",
  status: statusMap[response.status],
});

const toUserFromAuth = (
  response: BackendAuthResponse,
  fallbackStatus: UserStatus = "active"
): User => ({
  id: response.userId,
  fullName: response.username ?? response.email,
  username: response.username,
  email: response.email,
  role: roleMap[response.role],
  backendRole: response.role,
  isBlocked: false,
  status: fallbackStatus,
});

export const authApi = {
  async login(payload: AuthPayload): Promise<AuthSession> {
    const auth = await apiRequest<BackendAuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        login: payload.email,
        password: payload.password,
      }),
    });

    if (!auth.accessToken) {
      throw new Error("Сервер не вернул токен авторизации");
    }

    authTokenStorage.set(auth.accessToken);

    try {
      return {
        token: auth.accessToken,
        user: await this.getCurrentUser(),
      };
    } catch (error) {
      if (
        !authTokenStorage.get() ||
        (error instanceof ApiError && (error.status === 401 || error.status === 403))
      ) {
        authTokenStorage.clear();
        throw error;
      }
      return {
        token: auth.accessToken,
        user: toUserFromAuth(auth, "active"),
      };
    }
  },

  async register(payload: RegisterPayload): Promise<AuthSession> {
    const auth = await apiRequest<BackendAuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        email: payload.email,
        password: payload.password,
        studentCode: payload.studentCode,
        ...(payload.username ? { username: payload.username } : {}),
      }),
    });

    if (!auth.accessToken) {
      throw new Error("Сервер не вернул токен авторизации");
    }

    authTokenStorage.set(auth.accessToken);

    try {
      return {
        token: auth.accessToken,
        user: await this.getCurrentUser(),
      };
    } catch (error) {
      if (
        !authTokenStorage.get() ||
        (error instanceof ApiError && (error.status === 401 || error.status === 403))
      ) {
        authTokenStorage.clear();
        throw error;
      }
      return {
        token: auth.accessToken,
        user: toUserFromAuth(auth, "pending_verification"),
      };
    }
  },

  async getCurrentUser(): Promise<User> {
    const response = await apiRequest<BackendUserResponse>("/api/users/me");
    return toUser(response);
  },

  async changePassword(payload: ChangePasswordPayload): Promise<void> {
    await apiRequest<{ message: string }>("/api/users/me/password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async adminResetPassword(userId: string, newPassword: string): Promise<void> {
    await apiRequest<{ message: string }>(
      `/api/admin/users/${encodeURIComponent(userId)}/reset-password`,
      {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      }
    );
  },
};
