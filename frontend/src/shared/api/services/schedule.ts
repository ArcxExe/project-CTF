import { apiRequest, downloadApiFile } from "@/shared/api/client";
import type { SessionType } from "@/shared/types/attendance";
import type {
  ScheduleSession,
  ScheduleSessionPayload,
  StudentScheduleOverview,
} from "@/shared/types/schedule";

export const scheduleApi = {
  async listAdmin(params: {
    groupId?: string;
    flowId?: string;
    sessionType?: SessionType;
  } = {}): Promise<ScheduleSession[]> {
    const query = new URLSearchParams();
    if (params.groupId) query.set("groupId", params.groupId);
    if (params.flowId) query.set("flowId", params.flowId);
    if (params.sessionType) query.set("sessionType", params.sessionType);
    const qs = query.toString();
    return apiRequest<ScheduleSession[]>(qs ? `/api/admin/schedule?${qs}` : "/api/admin/schedule");
  },

  async create(payload: ScheduleSessionPayload): Promise<ScheduleSession> {
    return apiRequest<ScheduleSession>("/api/admin/schedule", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async update(id: string, payload: ScheduleSessionPayload): Promise<ScheduleSession> {
    return apiRequest<ScheduleSession>(`/api/admin/schedule/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async remove(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/schedule/${id}`, {
      method: "DELETE",
    });
  },

  async getMySchedule(): Promise<StudentScheduleOverview> {
    return apiRequest<StudentScheduleOverview>("/api/schedule/my");
  },

  async getMySession(id: string): Promise<ScheduleSession> {
    return apiRequest<ScheduleSession>(`/api/schedule/my/${id}`);
  },

  async checkIn(id: string): Promise<ScheduleSession> {
    return apiRequest<ScheduleSession>(`/api/schedule/my/${id}/check-in`, {
      method: "POST",
    });
  },

  async cancelCheckIn(id: string): Promise<ScheduleSession> {
    return apiRequest<ScheduleSession>(`/api/schedule/my/${id}/check-in`, {
      method: "DELETE",
    });
  },

  async downloadAllIcs(): Promise<void> {
    await downloadApiFile(
      "/api/schedule/my/export.ics",
      "schedule.ics",
      "Не удалось скачать файл календаря",
    );
  },

  async downloadSessionIcs(session: Pick<ScheduleSession, "id" | "sessionType" | "cycleNumber">): Promise<void> {
    const prefix = session.sessionType === "LECTURE" ? "lecture" : "practice";
    await downloadApiFile(
      `/api/schedule/my/${session.id}/export.ics`,
      `${prefix}-${session.cycleNumber}.ics`,
      "Не удалось скачать событие календаря",
    );
  },
};
