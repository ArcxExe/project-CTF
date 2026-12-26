package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

public record ApplyPromoTargetRequest(
        Integer targetSlot,
        LotteryStakeSource targetSource
) {}
