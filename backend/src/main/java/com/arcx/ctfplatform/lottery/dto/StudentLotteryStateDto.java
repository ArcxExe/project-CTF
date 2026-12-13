package com.arcx.ctfplatform.lottery.dto;

import java.time.Instant;
import java.util.List;

public record StudentLotteryStateDto(
        LotteryConfigDto config,
        List<LotteryRewardDto> rewards,
        StudentLotteryBalancesDto balances,
        LotterySpinDto pendingSpin,
        List<LotterySpinDto> history,
        Instant serverNow,
        boolean blackjackActive
) {
}
