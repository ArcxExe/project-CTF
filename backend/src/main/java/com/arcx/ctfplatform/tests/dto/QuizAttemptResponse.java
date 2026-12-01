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
        boolean autoClosedByTimeout
) {
    public static QuizAttemptResponse from(QuizAttempt attempt) {
        if (attempt == null) {
            return null;
        }
        return new QuizAttemptResponse(
                attempt.getId(),
                attempt.getQuizId(),
                attempt.getStudentId(),
                attempt.getStartedAt(),
                attempt.getCompletedAt(),
                attempt.getScore() != null ? attempt.getScore() : 0.0,
                attempt.getStatus(),
                attempt.getServerNow(),
                attempt.getRemainingSeconds(),
                attempt.getDraftAnswers() != null ? attempt.getDraftAnswers() : Collections.emptyMap(),
                attempt.isAutoClosedByTimeout()
        );
    }
}
