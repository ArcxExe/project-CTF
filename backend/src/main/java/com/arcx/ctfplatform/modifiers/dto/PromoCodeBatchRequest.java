package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

public record PromoCodeBatchRequest(
        @Size(max = 32) String prefix,
        @NotNull @Min(1) @Max(100) Integer count,
        @NotNull PromoModifierType modifierType,
        @NotNull BigDecimal value,
        Integer maxUses,
        Instant expiresAt
) {}
