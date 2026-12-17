package com.arcx.ctfplatform.support.dto;

import com.arcx.ctfplatform.support.entity.AiProvider;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AdminAiSupportSettingsUpdateRequest(
        boolean enabled,
        @NotNull(message = "Провайдер обязателен")
        AiProvider provider,
        @Size(max = 500, message = "URL API не должен превышать 500 символов")
        String apiBaseUrl,
        @Size(max = 1000, message = "API-токен не должен превышать 1000 символов")
        String apiKey,
        boolean clearApiKey,
        @Size(max = 150, message = "Название модели не должно превышать 150 символов")
        String model,
        @NotBlank(message = "Системная инструкция обязательна")
        @Size(max = 16000, message = "Системная инструкция не должна превышать 16000 символов")
        String systemPrompt,
        boolean includeStudentProgress,
        boolean includeGradingScale,
        boolean includeCtfTasks,
        boolean includeMaterials,
        @NotNull(message = "Дневной лимит сообщений обязателен")
        @Min(value = 1, message = "Дневной лимит сообщений должен быть от 1 до 500")
        @Max(value = 500, message = "Дневной лимит сообщений должен быть от 1 до 500")
        Integer dailyMessageLimit,
        @NotNull(message = "Лимит истории сообщений обязателен")
        @Min(value = 0, message = "Лимит истории сообщений должен быть от 0 до 40")
        @Max(value = 40, message = "Лимит истории сообщений должен быть от 0 до 40")
        Integer maxHistoryMessages,
        @NotNull(message = "Максимальная длина сообщения обязательна")
        @Min(value = 100, message = "Максимальная длина сообщения должна быть от 100 до 8000")
        @Max(value = 8000, message = "Максимальная длина сообщения должна быть от 100 до 8000")
        Integer maxMessageLength,
        @NotNull(message = "Бюджет контекста обязателен")
        @Min(value = 1000, message = "Бюджет контекста должен быть от 1000 до 24000")
        @Max(value = 24000, message = "Бюджет контекста должен быть от 1000 до 24000")
        Integer maxContextChars
) {
}
