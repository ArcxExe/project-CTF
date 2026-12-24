package com.arcx.ctfplatform.students.dto.lab;

import java.util.List;
import java.util.UUID;

public record StudentLabsOverviewDto(
        UUID studentId,
        String fullName,
        String studentCode,
        UUID groupId,
        String groupName,
        String studentStatus,
        double totalScore,
        double maxTotalScore,
        double lPercent,
        int acceptedLabsCount,
        int pendingConfirmationCount,
        int notStartedCount,
        boolean isEligible,
        List<LabDetailItemDto> labs
) {
}
