package com.arcx.ctfplatform.tests.dto;

import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;

import java.time.Instant;
import java.util.UUID;

public record AdminQuizAttemptSummaryResponse(
        UUID attemptId,
        UUID quizId,
        UUID studentId,
        String studentName,
        String studentCode,
        String groupName,
        QuizAttemptStatus status,
        Instant startedAt,
        Instant completedAt,
        boolean autoClosedByTimeout,
        Double score,
        double maxScore,
        int totalQuestions,
        int textQuestionsCount,
        int ungradedQuestionsCount,
        String reviewedByName,
        Instant reviewedAt,
        boolean hasManualKtOverride,
        int attemptNumber,
        int usedAttempts,
        int allowedAttempts,
        int extraAttempts
) {
    public AdminQuizAttemptSummaryResponse(
            UUID attemptId,
            UUID quizId,
            UUID studentId,
            String studentName,
            String studentCode,
            String groupName,
            QuizAttemptStatus status,
            Instant startedAt,
            Instant completedAt,
            boolean autoClosedByTimeout,
            Double score,
            double maxScore,
            int totalQuestions,
            int textQuestionsCount,
            int ungradedQuestionsCount,
            String reviewedByName,
            Instant reviewedAt,
            boolean hasManualKtOverride
    ) {
        this(
                attemptId,
                quizId,
                studentId,
                studentName,
                studentCode,
                groupName,
                status,
                startedAt,
                completedAt,
                autoClosedByTimeout,
                score,
                maxScore,
                totalQuestions,
                textQuestionsCount,
                ungradedQuestionsCount,
                reviewedByName,
                reviewedAt,
                hasManualKtOverride,
                1,
                1,
                1,
                0
        );
    }
}
