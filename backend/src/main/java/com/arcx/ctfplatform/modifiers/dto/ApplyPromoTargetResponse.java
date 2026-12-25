package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;

public record ApplyPromoTargetResponse(
        PromoCodeClaimDto claim,
        StudentLotteryBalancesDto balances
) {}
