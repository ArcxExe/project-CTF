import { apiRequest } from "@/shared/api/client";
import type {
  AdminAiSupportSettings,
  AdminAiSupportSettingsUpdate,
  AdminAiSupportTestRequest,
  AdminAiSupportTestResponse,
  SupportChatState,
  SupportSendMessageResponse,
} from "@/shared/types/support";

export const supportApi = {
  getAdminSettings(): Promise<AdminAiSupportSettings> {
    return apiRequest<AdminAiSupportSettings>("/api/admin/ai-support/settings");
  },

  updateAdminSettings(payload: AdminAiSupportSettingsUpdate): Promise<AdminAiSupportSettings> {
    return apiRequest<AdminAiSupportSettings>("/api/admin/ai-support/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  testConnection(payload?: AdminAiSupportTestRequest): Promise<AdminAiSupportTestResponse> {
    return apiRequest<AdminAiSupportTestResponse>("/api/admin/ai-support/test", {
      method: "POST",
      body: payload ? JSON.stringify(payload) : undefined,
    });
  },

  getChatState(): Promise<SupportChatState> {
    return apiRequest<SupportChatState>("/api/support/chat");
  },

  sendMessage(content: string): Promise<SupportSendMessageResponse> {
    return apiRequest<SupportSendMessageResponse>("/api/support/chat/messages", {
      method: "POST",
      body: JSON.stringify({ content }),
    });
  },

  clearChat(): Promise<void> {
    return apiRequest<void>("/api/support/chat/messages", {
      method: "DELETE",
    });
  },
};
