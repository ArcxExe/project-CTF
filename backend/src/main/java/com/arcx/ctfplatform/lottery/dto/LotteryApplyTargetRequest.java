package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

public record LotteryApplyTargetRequest(
        Integer targetSlot,
        LotteryStakeSource targetSource
) {
    public LotteryApplyTargetRequest(Integer targetSlot) {
        this(targetSlot, null);
    }
}
