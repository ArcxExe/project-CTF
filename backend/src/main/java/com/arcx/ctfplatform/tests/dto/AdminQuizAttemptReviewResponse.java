package com.arcx.ctfplatform.tests.dto;

import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminQuizAttemptReviewResponse(
        UUID attemptId,
        UUID quizId,
        String testTitle,
        Integer ktNumber,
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
        String reviewedByName,
        Instant reviewedAt,
        String reviewComment,
        boolean hasManualKtOverride,
        int ungradedTextQuestionsCount,
        List<AdminQuizAnswerReviewItem> answers,
        int attemptNumber,
        int usedAttempts,
        int allowedAttempts,
        int extraAttempts
) {
    public AdminQuizAttemptReviewResponse(
            UUID attemptId,
            UUID quizId,
            String testTitle,
            Integer ktNumber,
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
            String reviewedByName,
            Instant reviewedAt,
            String reviewComment,
            boolean hasManualKtOverride,
            int ungradedTextQuestionsCount,
            List<AdminQuizAnswerReviewItem> answers
    ) {
        this(
                attemptId,
                quizId,
                testTitle,
                ktNumber,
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
                reviewedByName,
                reviewedAt,
                reviewComment,
                hasManualKtOverride,
                ungradedTextQuestionsCount,
                answers,
                1,
                1,
                1,
                0
        );
    }
}
