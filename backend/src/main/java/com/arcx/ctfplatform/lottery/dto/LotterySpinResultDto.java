package com.arcx.ctfplatform.lottery.dto;

public record LotterySpinResultDto(
        LotterySpinDto spin,
        int rewardIndex,
        StudentLotteryStateDto state
) {
}
