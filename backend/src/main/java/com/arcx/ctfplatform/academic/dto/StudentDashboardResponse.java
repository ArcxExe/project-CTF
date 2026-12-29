package com.arcx.ctfplatform.academic.dto;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;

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
        List<GradeTarget> gradeTargets,
        double ktMax,
        int ctfNorm,
        boolean isEligible,
        double lPercent,
        double kPercent,
        double cPercent,
        Integer examScore,
        List<GradingScaleInterval> gradingScale,
        ScheduleSessionHighlight currentSession,
        ScheduleSessionHighlight nextSession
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
            List<MaterialSummary> recentMaterials,
            List<GradeTarget> gradeTargets,
            double ktMax,
            int ctfNorm,
            boolean isEligible,
            double lPercent,
            double kPercent,
            double cPercent,
            Integer examScore,
            List<GradingScaleInterval> gradingScale
    ) {
        this(
                fullName, groupName, bindingStatus, totalScore, currentGrade,
                nextGrade, pointsToNextGrade, labScore, labMax, ctfScore, ktScore,
                activeCompetitions, upcomingCompetitions, availableTests,
                labsSummary, recentMaterials, gradeTargets,
                ktMax, ctfNorm, isEligible, lPercent, kPercent, cPercent, examScore, gradingScale,
                null, null
        );
    }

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
            List<MaterialSummary> recentMaterials,
            List<GradeTarget> gradeTargets
    ) {
        this(
                fullName, groupName, bindingStatus, totalScore, currentGrade,
                nextGrade, pointsToNextGrade, labScore, labMax, ctfScore, ktScore,
                activeCompetitions, upcomingCompetitions, availableTests,
                labsSummary, recentMaterials, gradeTargets,
                100.0, 40, false, 0.0, 0.0, 0.0, null, List.of()
        );
    }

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
                labsSummary, recentMaterials, List.of(),
                100.0, 40, false, 0.0, 0.0, 0.0, null, List.of()
        );
    }

    public record GradingScaleInterval(
            double minScore,
            double maxScore,
            int grade
    ) {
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

    public record ScheduleSessionHighlight(
            UUID id,
            SessionType sessionType,
            int cycleNumber,
            String title,
            String location,
            String description,
            Instant startsAt,
            Instant endsAt,
            AttendanceStatus myAttendanceStatus,
            boolean canCheckIn,
            int materialsCount
    ) {
    }
}
