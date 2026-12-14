package com.arcx.ctfplatform.academic.group.dto;

import java.util.UUID;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AcademicGroupRequestDTO(
    @NotBlank(message = "Название группы обязательно")
    @Size(max = 50, message = "Название группы не должно превышать 50 символов")
    String name,
    UUID streamId,
    @Min(value = 0, message = "Количество лабораторных работ не может быть отрицательным")
    Integer maxLabs,
    @Min(value = AcademicGroup.MIN_CTF_NORM, message = "Норматив CTF должен быть не меньше 1")
    @Max(value = AcademicGroup.MAX_CTF_NORM, message = "Норматив CTF не должен превышать 100000")
    Integer ctfNorm
    ) {
    public AcademicGroupRequestDTO(String name, UUID streamId, Integer maxLabs) {
        this(name, streamId, maxLabs, null);
    }
}

