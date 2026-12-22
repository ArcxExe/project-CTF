package com.arcx.ctfplatform.lottery.dto;

import java.util.Map;
import java.util.UUID;

public record LotteryRatingRowDto(
        UUID studentId,
        String studentName,
        String groupName,
        int gamesCount,
        int wheelSpinsCount,
        int blackjackRoundsCount,
        int crashRoundsCount,
        int slotRoundsCount,
        double wonLab,
        double wonCtf,
        double wonKt,
        double lostLab,
        double lostCtf,
        double lostKt,
        int examGradesWon,
        Map<Integer, Integer> examGradeCounts
) {
}
