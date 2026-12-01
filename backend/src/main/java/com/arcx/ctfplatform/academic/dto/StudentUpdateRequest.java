package com.arcx.ctfplatform.academic.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record StudentUpdateRequest(
    @NotBlank(message = "Имя обязательно для заполнения")
    @Size(max = 100)
    String firstName,

    @NotBlank(message = "Фамилия обязательна для заполнения")
    @Size(max = 100)
    String lastName,

    @Size(max = 100)
    String middleName,

    @NotBlank(message = "Код студента обязателен для заполнения")
    @Size(max = 50)
    String studentCode,

    UUID groupId,

    @Min(1)
    Integer pairNumber
) {}
