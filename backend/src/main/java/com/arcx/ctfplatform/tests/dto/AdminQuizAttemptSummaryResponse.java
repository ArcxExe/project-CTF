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
        boolean hasManualKtOverride
) {
}
