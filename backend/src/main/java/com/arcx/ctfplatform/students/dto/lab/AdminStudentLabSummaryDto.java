package com.arcx.ctfplatform.students.dto.lab;

import java.util.List;
import java.util.UUID;

public record AdminStudentLabSummaryDto(
        UUID studentId,
        String fullName,
        String studentCode,
        UUID groupId,
        String groupName,
        String status,
        double totalScore,
        double lPercent,
        int acceptedLabsCount,
        int pendingConfirmationCount,
        int notStartedCount,
        boolean isEligible,
        List<LabCellSummary> labs
) {
    public record LabCellSummary(
            int labNumber,
            double score,
            double maxScore,
            boolean accepted,
            String status
    ) {
    }
}
