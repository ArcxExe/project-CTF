package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaimStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PromoCodeClaimDto(
        UUID id,
        UUID promoCodeId,
        String code,
        PromoModifierType modifierType,
        BigDecimal value,
        UUID studentId,
        String studentName,
        String groupName,
        Instant claimedAt,
        Instant appliedAt,
        PromoCodeClaimStatus status,
        BigDecimal remainingValue,
        BigDecimal appliedDelta,
        BigDecimal previousValue,
        BigDecimal newValue,
        List<LotteryAllocation> allocations
) {}
