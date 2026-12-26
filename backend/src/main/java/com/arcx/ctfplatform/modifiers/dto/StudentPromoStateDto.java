package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;

import java.util.List;

public record StudentPromoStateDto(
        StudentLotteryBalancesDto balances,
        List<PromoCodeClaimDto> pendingClaims,
        List<PromoCodeClaimDto> history
) {}
