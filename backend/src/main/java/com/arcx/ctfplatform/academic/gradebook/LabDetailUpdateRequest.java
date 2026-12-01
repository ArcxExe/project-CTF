package com.arcx.ctfplatform.academic.gradebook;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record LabDetailUpdateRequest(
        @NotNull UUID studentId,
        @Min(1) @Max(8) int labNumber,
        @DecimalMin("0.0") double rawScore,
        @DecimalMin("0.0") double defenseScore,
        @DecimalMin("0.0") @DecimalMax("1.0") Double penaltyCoefficient,
        Boolean acceptedOverride
) {}
