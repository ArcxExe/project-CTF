package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.Instant;

public record PromoCodeCreateRequest(
        @NotBlank String code,
        @NotNull PromoModifierType modifierType,
        @NotNull BigDecimal value,
        Integer maxUses,
        Instant expiresAt
) {}
