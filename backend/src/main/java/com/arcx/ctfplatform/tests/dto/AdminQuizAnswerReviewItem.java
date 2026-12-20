package com.arcx.ctfplatform.tests.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminQuizAnswerReviewItem(
        UUID questionId,
        String type,
        String text,
        String description,
        double maxPoints,
        int ordering,
        List<QuizOptionAdminResponse> options,
        List<String> selectedOptionIds,
        String textAnswer,
        Boolean autoIsCorrect,
        double autoPoints,
        Boolean manualIsCorrect,
        double awardedPoints,
        boolean manuallyGraded,
        String manualComment,
        String gradedByName,
        Instant gradedAt
) {
}
