package com.arcx.ctfplatform.challenges.hints;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AdminTaskHintRequest(
        @NotBlank(message = "Заголовок подсказки обязателен")
        @Size(max = 120, message = "Заголовок не должен превышать 120 символов")
        String title,
        @NotBlank(message = "Текст подсказки обязателен")
        String body,
        @Min(value = 0, message = "Штраф не может быть отрицательным")
        int penaltyPoints,
        int sortOrder
) {
}
