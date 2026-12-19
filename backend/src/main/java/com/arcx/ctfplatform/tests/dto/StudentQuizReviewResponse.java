package com.arcx.ctfplatform.tests.dto;

import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record StudentQuizReviewResponse(
        UUID attemptId,
        UUID quizId,
        QuizAttemptStatus status,
        Instant completedAt,
        boolean autoClosedByTimeout,
        Double score,
        Double maxScore,
        Instant reviewedAt,
        String reviewComment,
        List<StudentQuizAnswerReviewItem> answers
) {
}
