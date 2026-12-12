package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;

import java.util.UUID;

public record LotteryRewardDto(
        UUID id,
        String label,
        LotteryRewardType rewardType,
        double rewardValue,
        double weight,
        double probabilityPercent,
        String color,
        int sortOrder,
        boolean active
) {
}
