package com.arcx.ctfplatform.tests.dto;

import java.util.UUID;

import com.arcx.ctfplatform.tests.entity.QuizQuestion;

public record QuizQuestionAdminResponse(
        UUID id,
        UUID testId,
        String type,
        String text,
        String description,
        Integer points,
        Integer ordering
) {
    public static QuizQuestionAdminResponse from(QuizQuestion question) {
        if (question == null) {
            return null;
        }
        return new QuizQuestionAdminResponse(
                question.getId(),
                question.getTestId(),
                question.getType(),
                question.getText(),
                question.getDescription(),
                question.getPoints(),
                question.getOrdering()
        );
    }
}
