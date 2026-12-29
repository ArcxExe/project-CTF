import { apiRequest } from "@/shared/api/client";

export type NotificationType =
  | "TEST_OPENED"
  | "TEST_ATTEMPT_GRANTED"
  | "QUIZ_REVIEWED"
  | "COMPETITION_SCHEDULED"
  | "COMPETITION_STARTING_SOON"
  | "COMPETITION_OPENED"
  | "COMPETITION_ENDING_SOON"
  | "LAB_UPDATED"
  | "KT_SCORE_UPDATED"
  | "CTF_SCORE_UPDATED"
  | "SCORE_ADJUSTMENT"
  | "EXAM_GRADE_UPDATED"
  | "MATERIAL_PUBLISHED"
  | "CLASS_SCHEDULED"
  | "CLASS_UPDATED"
  | "BINDING_STATUS"
  | "SYSTEM";

export type NotificationCategoryFilter = "all" | "tests" | "ctf" | "grades" | "other";

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPageResponse {
  items: NotificationItem[];
  unreadCount: number;
  totalElements: number;
  totalPages: number;
  page: number;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface MarkAllReadResponse {
  updated: number;
  unreadCount: number;
}

export interface ClearReadResponse {
  deleted: number;
  unreadCount: number;
}

export interface NotificationCategoryPrefs {
  tests: boolean;
  ctf: boolean;
  labs: boolean;
  kt: boolean;
  ctfScore: boolean;
  exam: boolean;
  materials: boolean;
  chat: boolean;
  schedule?: boolean;
}

export interface NotificationPreferences {
  siteToastsEnabled: boolean;
  telegramConfigured: boolean;
  telegramLinked: boolean;
  telegramEnabled: boolean;
  siteToasts: NotificationCategoryPrefs;
  telegram: NotificationCategoryPrefs;
  quietHoursEnabled?: boolean;
  quietHoursStart?: number;
  quietHoursEnd?: number;
}

export interface NotificationPreferencesPatch {
  siteToastsEnabled?: boolean;
  telegramEnabled?: boolean;
  siteToasts?: Partial<NotificationCategoryPrefs>;
  telegram?: Partial<NotificationCategoryPrefs>;
  quietHoursEnabled?: boolean;
  quietHoursStart?: number;
  quietHoursEnd?: number;
}

export const notificationsApi = {
  async list(
    params: {
      unreadOnly?: boolean;
      category?: NotificationCategoryFilter;
      page?: number;
      size?: number;
    } = {},
  ): Promise<NotificationPageResponse> {
    const query = new URLSearchParams();
    query.set("unreadOnly", String(Boolean(params.unreadOnly)));
    if (params.category && params.category !== "all") {
      query.set("category", params.category);
    }
    query.set("page", String(params.page ?? 0));
    query.set("size", String(params.size ?? 20));
    return apiRequest<NotificationPageResponse>(`/api/notifications?${query.toString()}`);
  },

  async getUnreadCount(): Promise<UnreadCountResponse> {
    return apiRequest<UnreadCountResponse>("/api/notifications/unread-count");
  },

  async markAsRead(id: string): Promise<NotificationItem> {
    return apiRequest<NotificationItem>(`/api/notifications/${id}/read`, {
      method: "PATCH",
    });
  },

  async markAllAsRead(): Promise<MarkAllReadResponse> {
    return apiRequest<MarkAllReadResponse>("/api/notifications/read-all", {
      method: "POST",
    });
  },

  async deleteNotification(id: string): Promise<void> {
    await apiRequest<void>(`/api/notifications/${id}`, {
      method: "DELETE",
    });
  },

  async clearRead(): Promise<ClearReadResponse> {
    return apiRequest<ClearReadResponse>("/api/notifications/read", {
      method: "DELETE",
    });
  },

  async getPreferences(): Promise<NotificationPreferences> {
    return apiRequest<NotificationPreferences>("/api/notifications/preferences");
  },

  async updatePreferences(patch: NotificationPreferencesPatch): Promise<NotificationPreferences> {
    return apiRequest<NotificationPreferences>("/api/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
  },
};
