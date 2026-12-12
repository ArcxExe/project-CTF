package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

import java.time.Instant;
import java.util.UUID;

public record LotterySpinDto(
        UUID id,
        UUID studentId,
        String studentName,
        String groupName,
        LotteryStakeSource stakeSource,
        Integer stakeSlot,
        double stakeAmount,
        UUID rewardId,
        String rewardLabel,
        LotteryRewardType rewardType,
        double rewardValue,
        String rewardColor,
        LotterySpinStatus status,
        Integer targetSlot,
        Double appliedDelta,
        Double previousValue,
        Double newValue,
        Instant targetDeadlineAt,
        boolean autoApplied,
        Instant createdAt,
        Instant appliedAt
) {
}
