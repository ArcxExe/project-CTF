package com.arcx.ctfplatform.academic.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record StudentCreateRequest(
    @NotBlank @Size(max = 100) String firstName,
    @NotBlank @Size(max = 100) String lastName,
    @Size(max = 100) String middleName,
    @NotBlank @Size(max = 50) String studentCode,
    UUID groupId,
    @Min(1) Integer pairNumber
) {}
