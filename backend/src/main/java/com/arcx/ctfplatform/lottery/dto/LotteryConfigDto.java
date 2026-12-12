package com.arcx.ctfplatform.lottery.dto;

import java.time.Instant;

public record LotteryConfigDto(
        boolean enabled,
        String title,
        String description,
        boolean acceptCtf,
        int minBetCtf,
        boolean acceptLab,
        double minBetLab,
        boolean acceptKt,
        double minBetKt,
        Instant updatedAt
) {
}
