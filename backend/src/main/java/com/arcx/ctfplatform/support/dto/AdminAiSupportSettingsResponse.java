package com.arcx.ctfplatform.support.dto;

import com.arcx.ctfplatform.support.entity.AiProvider;

import java.time.Instant;
import java.util.Map;

public record AdminAiSupportSettingsResponse(
        boolean enabled,
        AiProvider provider,
        String apiBaseUrl,
        boolean hasApiKey,
        String apiKeyMasked,
        String model,
        String systemPrompt,
        boolean includeStudentProgress,
        boolean includeGradingScale,
        boolean includeCtfTasks,
        boolean includeMaterials,
        int dailyMessageLimit,
        int maxHistoryMessages,
        int maxMessageLength,
        int maxContextChars,
        Instant updatedAt,
        String defaultSystemPrompt,
        Map<AiProvider, String> providerDefaults,
        AdminAiSupportStatsDto stats
) {
}
