package com.arcx.ctfplatform.lottery.dto;

import java.util.List;

public record AdminLotteryStateDto(
        LotteryConfigDto config,
        List<LotteryRewardDto> rewards,
        List<LotterySpinDto> spins,
        AdminHistory historyInfo
) {
}
