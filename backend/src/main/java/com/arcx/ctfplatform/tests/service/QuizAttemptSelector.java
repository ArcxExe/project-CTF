package com.arcx.ctfplatform.tests.service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;

public final class QuizAttemptSelector {

    public static final Comparator<QuizAttempt> LATEST_ATTEMPT_COMPARATOR = Comparator
            .comparingInt((QuizAttempt a) -> a.getAttemptNumber() != null ? a.getAttemptNumber() : 1)
            .thenComparing(QuizAttempt::getCompletedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
            .thenComparing(QuizAttempt::getStartedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
            .thenComparing(QuizAttempt::getId, Comparator.nullsFirst(Comparator.naturalOrder()));

    private QuizAttemptSelector() {
    }

    public static QuizAttempt latestCompleted(Collection<QuizAttempt> attempts) {
        if (attempts == null || attempts.isEmpty()) {
            return null;
        }
        QuizAttempt best = null;
        for (QuizAttempt attempt : attempts) {
            if (attempt == null || attempt.getStatus() != QuizAttemptStatus.COMPLETED) {
                continue;
            }
            if (best == null || LATEST_ATTEMPT_COMPARATOR.compare(attempt, best) > 0) {
                best = attempt;
            }
        }
        return best;
    }

    public static Map<UUID, QuizAttempt> latestCompletedByQuizId(Collection<QuizAttempt> attempts) {
        if (attempts == null || attempts.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, QuizAttempt> byQuiz = new HashMap<>();
        for (QuizAttempt attempt : attempts) {
            if (attempt == null || attempt.getStatus() != QuizAttemptStatus.COMPLETED || attempt.getQuizId() == null) {
                continue;
            }
            byQuiz.merge(attempt.getQuizId(), attempt,
                    (existing, candidate) -> LATEST_ATTEMPT_COMPARATOR.compare(candidate, existing) >= 0 ? candidate : existing);
        }
        return byQuiz;
    }

    public static List<QuizAttempt> latestCompletedPerStudentAndQuiz(Collection<QuizAttempt> attempts) {
        if (attempts == null || attempts.isEmpty()) {
            return Collections.emptyList();
        }
        record StudentQuizKey(UUID studentId, UUID quizId) {}
        Map<StudentQuizKey, QuizAttempt> latest = new HashMap<>();
        List<QuizAttempt> withoutKeys = new ArrayList<>();
        for (QuizAttempt attempt : attempts) {
            if (attempt == null || attempt.getStatus() != QuizAttemptStatus.COMPLETED) {
                continue;
            }
            if (attempt.getStudentId() == null || attempt.getQuizId() == null) {
                withoutKeys.add(attempt);
                continue;
            }
            StudentQuizKey key = new StudentQuizKey(attempt.getStudentId(), attempt.getQuizId());
            latest.merge(key, attempt,
                    (existing, candidate) -> LATEST_ATTEMPT_COMPARATOR.compare(candidate, existing) >= 0 ? candidate : existing);
        }
        List<QuizAttempt> result = new ArrayList<>(latest.size() + withoutKeys.size());
        result.addAll(latest.values());
        result.addAll(withoutKeys);
        return result;
    }

    public static QuizAttempt latestSubmitted(Collection<QuizAttempt> attempts) {
        if (attempts == null || attempts.isEmpty()) {
            return null;
        }
        QuizAttempt best = null;
        for (QuizAttempt attempt : attempts) {
            if (attempt == null) {
                continue;
            }
            if (attempt.getStatus() != QuizAttemptStatus.COMPLETED && attempt.getStatus() != QuizAttemptStatus.PENDING_REVIEW) {
                continue;
            }
            if (best == null || LATEST_ATTEMPT_COMPARATOR.compare(attempt, best) > 0) {
                best = attempt;
            }
        }
        return best;
    }

    public static boolean isNewer(QuizAttempt candidate, QuizAttempt existing) {
        if (candidate == null) {
            return false;
        }
        if (existing == null) {
            return true;
        }
        return LATEST_ATTEMPT_COMPARATOR.compare(candidate, existing) > 0;
    }
}
