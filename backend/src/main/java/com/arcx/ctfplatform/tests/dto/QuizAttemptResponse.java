package com.arcx.ctfplatform.tests.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;

public record QuizAttemptResponse(
        UUID id,
        UUID quizId,
        UUID studentId,
        Instant startedAt,
        Instant completedAt,
        Double score,
        QuizAttemptStatus status,
        Instant serverNow,
        Long remainingSeconds,
        Map<String, List<String>> draftAnswers,
        boolean autoClosedByTimeout,
        Instant reviewedAt,
        String reviewComment,
        int attemptNumber
) {
    public QuizAttemptResponse(
            UUID id,
            UUID quizId,
            UUID studentId,
            Instant startedAt,
            Instant completedAt,
            Double score,
            QuizAttemptStatus status,
            Instant serverNow,
            Long remainingSeconds,
            Map<String, List<String>> draftAnswers,
            boolean autoClosedByTimeout,
            Instant reviewedAt,
            String reviewComment
    ) {
        this(
                id,
                quizId,
                studentId,
                startedAt,
                completedAt,
                score,
                status,
                serverNow,
                remainingSeconds,
                draftAnswers,
                autoClosedByTimeout,
                reviewedAt,
                reviewComment,
                1
        );
    }
    public QuizAttemptResponse(
            UUID id,
            UUID quizId,
            UUID studentId,
            Instant startedAt,
            Instant completedAt,
            Double score,
            QuizAttemptStatus status,
            Instant serverNow,
            Long remainingSeconds,
            Map<String, List<String>> draftAnswers,
            boolean autoClosedByTimeout
    ) {
        this(
                id,
                quizId,
                studentId,
                startedAt,
                completedAt,
                score,
                status,
                serverNow,
                remainingSeconds,
                draftAnswers,
                autoClosedByTimeout,
                null,
                null
        );
    }

    public static QuizAttemptResponse from(QuizAttempt attempt) {
        if (attempt == null) {
            return null;
        }
        boolean pendingReview = attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW;
        return new QuizAttemptResponse(
                attempt.getId(),
                attempt.getQuizId(),
                attempt.getStudentId(),
                attempt.getStartedAt(),
                attempt.getCompletedAt(),
                pendingReview ? 0.0 : (attempt.getScore() != null ? attempt.getScore() : 0.0),
                attempt.getStatus(),
                attempt.getServerNow(),
                attempt.getRemainingSeconds(),
                attempt.getDraftAnswers() != null ? attempt.getDraftAnswers() : Collections.emptyMap(),
                attempt.isAutoClosedByTimeout(),
                pendingReview ? null : attempt.getReviewedAt(),
                pendingReview ? null : attempt.getReviewComment(),
                attempt.getAttemptNumber() != null && attempt.getAttemptNumber() >= 1 ? attempt.getAttemptNumber() : 1
        );
    }
}
