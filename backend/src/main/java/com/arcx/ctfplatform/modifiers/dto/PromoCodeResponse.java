package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.modifiers.entity.PromoCodeStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PromoCodeResponse(
        UUID id,
        String code,
        PromoModifierType modifierType,
        BigDecimal value,
        boolean isUsed,
        UUID usedByStudentId,
        String usedByStudentName,
        Instant usedAt,
        Integer maxUses,
        Integer usedCount,
        Instant expiresAt,
        PromoCodeStatus status,
        List<PromoCodeClaimDto> recentClaims
) {}
