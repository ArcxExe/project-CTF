package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

public record AdminForceApplyRequest(
        Integer targetSlot,
        LotteryStakeSource targetSource
) {
    public AdminForceApplyRequest(Integer targetSlot) {
        this(targetSlot, null);
    }
}
