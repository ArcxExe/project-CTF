package com.arcx.ctfplatform.students.dto.lab;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record LabCreditUpdateRequest(
        @NotNull Boolean accepted,
        @Size(max = 500) String reason
) {
}
