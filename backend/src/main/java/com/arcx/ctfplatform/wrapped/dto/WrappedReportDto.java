package com.arcx.ctfplatform.wrapped.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Complete CTF Wrapped report payload shared across backend aggregators,
 * narrative engine, REST endpoints, and Hall of Fame computations.
 */
public record WrappedReportDto(
        UUID studentId,
        String fullName,
        String groupName,
        String periodTitle,
        Instant periodFrom,
        Instant periodTo,
        String teacherNote,
        Instant generatedAt,
        RhythmDto rhythm,
        CtfStatsDto ctf,
        StudyStatsDto study,
        ScoreSwingsDto scoreSwings,
        WrappedCasinoDto casino,
        SocialStatsDto social,
        ArchetypeDto archetype,
        List<WrappedBadgeDto> badges,
        WrappedQuotesDto quotes
) {
    public record RhythmDto(
            int[] hourlyActivity,
            Integer peakHour,
            Integer peakDayOfWeek,
            String peakDayName,
            double nightActivityPercent,
            int activeDaysCount,
            int longestStreakDays,
            int totalEventsCount
    ) {}

    public record FastestSolveDto(
            String taskTitle,
            String category,
            long durationSeconds
    ) {}

    public record StubbornSolveDto(
            String taskTitle,
            String category,
            int attemptsCount
    ) {}

    public record CategoryBreakdownDto(
            String category,
            int solvedCount
    ) {}

    public record CtfStatsDto(
            int uniqueSolvedCount,
            int totalAttempts,
            int correctAttempts,
            int wrongAttempts,
            double accuracyPercent,
            int sniperSolvesCount,
            int firstBloodsCount,
            FastestSolveDto fastestSolve,
            StubbornSolveDto mostStubbornSolve,
            String topCategory,
            List<CategoryBreakdownDto> categories,
            @JsonIgnore List<Instant> activityTimestamps
    ) {}

    public record StudyStatsDto(
            double sScore,
            double cumulativeGrade,
            Integer examScore,
            Integer finalGrade,
            double labScore,
            double labMax,
            int acceptedLabsCount,
            int labsTotalCount,
            double ktScore,
            double ctfScore,
            int groupRank,
            int groupTotal,
            double groupPercentile,
            Integer flowRank,
            Integer flowTotal,
            int quizzesCompleted,
            double quizAvgPercent,
            double quizBestPercent,
            int perfectQuizzesCount,
            int presentCount,
            int absentCount,
            int excusedCount,
            Double attendancePercent
    ) {}

    public record SwingHighlightDto(
            String label,
            double delta,
            String unit,
            String reason,
            Instant at
    ) {}

    public record TeacherChangesDto(
            int totalChanges,
            int positiveCount,
            int negativeCount,
            double ctfNetDelta,
            double labNetDelta,
            int ktChangesCount,
            int examChangesCount,
            SwingHighlightDto biggestBonus,
            SwingHighlightDto biggestPenalty
    ) {}

    public record PromoChangesDto(
            int redeemedCount,
            List<String> bonusSummaries,
            double ctfBonusTotal,
            double labBonusTotal,
            double ktBonusTotal
    ) {}

    public record ScoreSwingsDto(
            TeacherChangesDto teacherChanges,
            PromoChangesDto promoChanges,
            int casinoChangesCount,
            int totalScoreSwingEvents,
            @JsonIgnore List<Instant> labActivityTimestamps
    ) {}

    public record SocialStatsDto(
            int messagesToTeacher,
            int aiQuestionsCount,
            int promoCodesRedeemed
    ) {}

    public record ArchetypeDto(
            String code,
            String title,
            String description,
            String emoji
    ) {}

    public record WrappedBadgeDto(
            String code,
            String label,
            String emoji
    ) {}

    public record WrappedQuotesDto(
            String intro,
            String rhythm,
            String ctf,
            String study,
            String swings,
            String casino,
            String social,
            String archetype,
            String summary
    ) {}
}
