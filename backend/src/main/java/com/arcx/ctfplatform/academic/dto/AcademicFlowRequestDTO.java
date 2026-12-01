package com.arcx.ctfplatform.academic.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AcademicFlowRequestDTO(
    @NotBlank @Size(max = 100) String name,
    @Pattern(regexp = "^\\d{4}/\\d{4}$", message = "academicYear must have format YYYY/YYYY") String academicYear
) {
    public AcademicFlowRequestDTO(String name) {
        this(name, null);
    }
}
