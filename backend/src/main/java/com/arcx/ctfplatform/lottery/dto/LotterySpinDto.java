package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record LotterySpinDto(
        UUID id,
        UUID studentId,
        String studentName,
        String groupName,
        LotteryStakeSource stakeSource,
        Integer stakeSlot,
        double stakeAmount,
        double stakeMultiplier,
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
        double remainingValue,
        List<LotteryAllocation> allocations,
        Instant targetDeadlineAt,
        boolean autoApplied,
        Instant createdAt,
        Instant appliedAt
) {
}
