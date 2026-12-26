package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;

public record RedeemPromoCodeResponse(
        boolean accepted,
        String message,
        int bonusPoints,
        int bonusAttempts,
        PromoCodeClaimDto claim,
        StudentLotteryBalancesDto balances
) {}
