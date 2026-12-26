package com.arcx.ctfplatform.tests.dto;

import java.util.List;
import java.util.UUID;

public record StudentQuizAnswerReviewItem(
        UUID questionId,
        String type,
        String text,
        String description,
        double maxPoints,
        int ordering,
        List<String> selectedOptionTexts,
        String textAnswer,
        Boolean isCorrect,
        String verdict,
        Double awardedPoints,
        String manualComment,
        int questionNumber
) {
    public StudentQuizAnswerReviewItem(
            UUID questionId,
            String type,
            String text,
            String description,
            double maxPoints,
            int ordering,
            List<String> selectedOptionTexts,
            String textAnswer,
            Boolean isCorrect,
            String verdict,
            Double awardedPoints,
            String manualComment
    ) {
        this(
                questionId,
                type,
                text,
                description,
                maxPoints,
                ordering,
                selectedOptionTexts,
                textAnswer,
                isCorrect,
                verdict,
                awardedPoints,
                manualComment,
                ordering
        );
    }
}
