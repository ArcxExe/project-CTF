import { apiRequest } from "@/shared/api/client";

export type NotificationType =
  | "SCORE_ADJUSTMENT"
  | "QUIZ_REVIEWED"
  | "LAB_UPDATED"
  | "EXAM_GRADE_UPDATED"
  | "MATERIAL_PUBLISHED"
  | "COMPETITION_OPENED"
  | "BINDING_STATUS"
  | "SYSTEM";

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

export const notificationsApi = {
  async list(params: { unreadOnly?: boolean; page?: number; size?: number } = {}): Promise<NotificationPageResponse> {
    const query = new URLSearchParams();
    query.set("unreadOnly", String(Boolean(params.unreadOnly)));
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
};
