export type AiProvider = "OPENROUTER" | "GEMINI" | "OPENAI_COMPATIBLE";

export interface AdminAiSupportStats {
  messagesToday: number;
  messagesTotal: number;
  activeUsersToday: number;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface AdminAiSupportSettings {
  enabled: boolean;
  provider: AiProvider;
  apiBaseUrl: string | null;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  model: string;
  systemPrompt: string;
  includeStudentProgress: boolean;
  includeGradingScale: boolean;
  includeCtfTasks: boolean;
  includeMaterials: boolean;
  dailyMessageLimit: number;
  maxHistoryMessages: number;
  maxMessageLength: number;
  maxContextChars: number;
  updatedAt: string | null;
  defaultSystemPrompt: string;
  providerDefaults: Record<AiProvider, string>;
  stats: AdminAiSupportStats;
}

export interface AdminAiSupportSettingsUpdate {
  enabled: boolean;
  provider: AiProvider;
  apiBaseUrl?: string | null;
  apiKey?: string | null;
  clearApiKey?: boolean;
  model?: string | null;
  systemPrompt: string;
  includeStudentProgress: boolean;
  includeGradingScale: boolean;
  includeCtfTasks: boolean;
  includeMaterials: boolean;
  dailyMessageLimit: number;
  maxHistoryMessages: number;
  maxMessageLength: number;
  maxContextChars: number;
}

export interface AdminAiSupportTestRequest {
  provider?: AiProvider;
  apiBaseUrl?: string | null;
  model?: string | null;
  apiKey?: string | null;
}

export interface AdminAiSupportTestResponse {
  ok: boolean;
  latencyMs: number;
  replyPreview: string | null;
  error: string | null;
}

export type SupportChatMessageRole = "USER" | "ASSISTANT";

export interface SupportChatMessage {
  id: string;
  role: SupportChatMessageRole;
  content: string;
  provider?: AiProvider | null;
  model?: string | null;
  createdAt: string;
}

export interface SupportChatState {
  enabled: boolean;
  configured: boolean;
  messages: SupportChatMessage[];
  remainingToday: number;
  dailyLimit: number;
  maxMessageLength: number;
}

export interface SupportSendMessageResponse {
  userMessage: SupportChatMessage;
  assistantMessage: SupportChatMessage;
  remainingToday: number;
  dailyLimit: number;
}

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  OPENROUTER: "OpenRouter",
  GEMINI: "Google Gemini",
  OPENAI_COMPATIBLE: "OpenAI-совместимый API",
};

export const AI_PROVIDER_OPTIONS: AiProvider[] = [
  "OPENROUTER",
  "GEMINI",
  "OPENAI_COMPATIBLE",
];
