package com.arcx.ctfplatform.support.dto;

import com.arcx.ctfplatform.support.entity.AiProvider;
import jakarta.validation.constraints.Size;

public record AdminAiSupportTestRequest(
        AiProvider provider,
        @Size(max = 500, message = "URL API не должен превышать 500 символов")
        String apiBaseUrl,
        @Size(max = 150, message = "Название модели не должно превышать 150 символов")
        String model,
        @Size(max = 1000, message = "API-токен не должен превышать 1000 символов")
        String apiKey
) {
}
