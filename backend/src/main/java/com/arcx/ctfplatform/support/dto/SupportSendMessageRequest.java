package com.arcx.ctfplatform.support.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SupportSendMessageRequest(
        @NotBlank(message = "Сообщение не может быть пустым")
        @Size(max = 8000, message = "Сообщение не должно превышать 8000 символов")
        String content
) {
}
