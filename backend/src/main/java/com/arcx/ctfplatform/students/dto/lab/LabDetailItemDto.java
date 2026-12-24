package com.arcx.ctfplatform.students.dto.lab;

import java.util.List;

public record LabDetailItemDto(
        int labNumber,
        double score,
        double maxScore,
        double rawScore,
        double maxRawScore,
        double defenseScore,
        double maxDefenseScore,
        double penaltyCoefficient,
        boolean accepted,
        String status,
        List<LabHistoryEntryDto> history
) {
}
