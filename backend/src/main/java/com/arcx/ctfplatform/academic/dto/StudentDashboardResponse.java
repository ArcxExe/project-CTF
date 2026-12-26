package com.arcx.ctfplatform.academic.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record StudentDashboardResponse(
        String fullName,
        String groupName,
        String bindingStatus,
        double totalScore,
        Integer currentGrade,
        Integer nextGrade,
        Double pointsToNextGrade,
        double labScore,
        double labMax,
        int ctfScore,
        double ktScore,
        List<CompetitionSummary> activeCompetitions,
        List<CompetitionSummary> upcomingCompetitions,
        List<AvailableTestSummary> availableTests,
        LabsSummary labsSummary,
        List<MaterialSummary> recentMaterials,
        List<GradeTarget> gradeTargets
) {
    public StudentDashboardResponse(
            String fullName,
            String groupName,
            String bindingStatus,
            double totalScore,
            Integer currentGrade,
            Integer nextGrade,
            Double pointsToNextGrade,
            double labScore,
            double labMax,
            int ctfScore,
            double ktScore,
            List<CompetitionSummary> activeCompetitions,
            List<CompetitionSummary> upcomingCompetitions,
            List<AvailableTestSummary> availableTests,
            LabsSummary labsSummary,
            List<MaterialSummary> recentMaterials
    ) {
        this(
                fullName, groupName, bindingStatus, totalScore, currentGrade,
                nextGrade, pointsToNextGrade, labScore, labMax, ctfScore, ktScore,
                activeCompetitions, upcomingCompetitions, availableTests,
                labsSummary, recentMaterials, List.of()
        );
    }

    public record GradeTarget(
            int grade,
            double threshold,
            double pointsRemaining,
            boolean achieved
    ) {
    }
    public record CompetitionSummary(
            UUID id,
            String title,
            Instant startsAt,
            Instant endsAt,
            String status,
            int solvedCount,
            int totalTasks,
            boolean testMode,
            boolean accessLocked
    ) {
        public CompetitionSummary(
                UUID id,
                String title,
                Instant startsAt,
                Instant endsAt,
                String status,
                int solvedCount,
                int totalTasks,
                boolean testMode
        ) {
            this(id, title, startsAt, endsAt, status, solvedCount, totalTasks, testMode, false);
        }
    }

    public record AvailableTestSummary(
            UUID id,
            String title,
            Instant endsAt,
            int remainingAttempts,
            boolean inProgress,
            Integer timeLimitMinutes
    ) {
    }

    public record LabsSummary(
            int completedCount,
            int totalCount,
            int pendingCount
    ) {
    }

    public record MaterialSummary(
            UUID id,
            String title,
            String categoryName,
            Instant createdAt
    ) {
    }
}
