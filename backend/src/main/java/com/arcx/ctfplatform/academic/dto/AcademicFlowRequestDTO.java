package com.arcx.ctfplatform.academic.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AcademicFlowRequestDTO(
    @NotBlank @Size(max = 100) String name
) {}
