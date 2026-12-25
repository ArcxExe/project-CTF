package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record PromoCodeCreateRequest(
    @NotBlank String code,
    @NotNull PromoModifierType modifierType,
    BigDecimal value,
    Integer maxUses
) {}

