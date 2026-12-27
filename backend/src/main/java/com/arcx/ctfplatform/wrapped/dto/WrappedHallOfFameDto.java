package com.arcx.ctfplatform.wrapped.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record WrappedHallOfFameDto(
        String periodTitle,
        Instant periodFrom,
        Instant periodTo,
        boolean includeCasino,
        UUID flowId,
        UUID groupId,
        int studentsCount,
        SummaryStatsDto summary,
        List<NominationDto> nominations,
        Instant generatedAt
) {
    public record SummaryStatsDto(
            int totalCtfSolves,
            int totalFirstBloods,
            int totalAcceptedLabs,
            double avgSScore,
            double avgAccuracyPercent,
            int totalCasinoRounds,
            int totalScoreSwingEvents
    ) {}

    public record NominationEntryDto(
            UUID studentId,
            String fullName,
            String groupName,
            double value,
            String formattedValue,
            String detail
    ) {}

    public record NominationDto(
            String code,
            String title,
            String emoji,
            List<NominationEntryDto> leaders
    ) {}
}
