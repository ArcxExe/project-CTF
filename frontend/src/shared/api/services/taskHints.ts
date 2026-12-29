import { apiRequest } from "@/shared/api/client";

export interface AdminTaskHint {
  id: string;
  taskId: string;
  sortOrder: number;
  title: string;
  body: string;
  penaltyPoints: number;
  createdAt: string;
}

export interface AdminTaskHintPayload {
  title: string;
  body: string;
  penaltyPoints: number;
  sortOrder: number;
}

export interface StudentTaskHint {
  id: string;
  taskId: string;
  sortOrder: number;
  title: string;
  penaltyPoints: number;
  unlocked: boolean;
  body: string | null;
  unlockedAt: string | null;
}

export const taskHintsApi = {
  listAdmin: (taskId: string) =>
    apiRequest<AdminTaskHint[]>(`/api/admin/tasks/${taskId}/hints`),

  create: (taskId: string, payload: AdminTaskHintPayload) =>
    apiRequest<AdminTaskHint>(`/api/admin/tasks/${taskId}/hints`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  update: (taskId: string, hintId: string, payload: AdminTaskHintPayload) =>
    apiRequest<AdminTaskHint>(`/api/admin/tasks/${taskId}/hints/${hintId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  remove: (taskId: string, hintId: string) =>
    apiRequest<void>(`/api/admin/tasks/${taskId}/hints/${hintId}`, {
      method: "DELETE",
    }),

  listStudent: (taskId: string) =>
    apiRequest<StudentTaskHint[]>(`/api/challenges/${taskId}/hints`),

  unlock: (taskId: string, hintId: string) =>
    apiRequest<StudentTaskHint>(`/api/challenges/${taskId}/hints/${hintId}/unlock`, {
      method: "POST",
    }),
};
