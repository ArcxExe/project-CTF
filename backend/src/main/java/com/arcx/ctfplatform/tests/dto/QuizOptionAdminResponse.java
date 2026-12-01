package com.arcx.ctfplatform.tests.dto;

import java.util.UUID;

import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.fasterxml.jackson.annotation.JsonProperty;

public record QuizOptionAdminResponse(
        UUID id,
        UUID questionId,
        String optionText,
        @JsonProperty("isCorrect") boolean isCorrect,
        Integer sequenceOrder
) {
    @JsonProperty("correct")
    public boolean getCorrect() {
        return isCorrect;
    }

    public static QuizOptionAdminResponse from(QuizOption option) {
        if (option == null) {
            return null;
        }
        return new QuizOptionAdminResponse(
                option.getId(),
                option.getQuestionId(),
                option.getOptionText(),
                option.isCorrect(),
                option.getSequenceOrder()
        );
    }
}
