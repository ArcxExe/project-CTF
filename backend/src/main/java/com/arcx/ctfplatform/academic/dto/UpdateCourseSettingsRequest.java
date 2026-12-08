package com.arcx.ctfplatform.academic.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record UpdateCourseSettingsRequest(
        @NotNull(message = "Норматив CTF обязателен")
        @Min(value = 1, message = "Норматив CTF должен быть не меньше 1")
        @Max(value = 100000, message = "Норматив CTF не должен превышать 100000")
        Integer ctfNorm
) {
}
