package com.arcx.ctfplatform.tests.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record QuizReviewUpdateRequest(
        @Valid List<AnswerGradeItem> answers,
        @Size(max = 4000, message = "Комментарий не должен превышать 4000 символов")
        String reviewComment,
        @JsonProperty("finalize")
        boolean finalizeReview
) {
    public record AnswerGradeItem(
            @NotNull(message = "questionId is required")
            UUID questionId,
            Boolean isCorrect,
            Double awardedPoints,
            @Size(max = 4000, message = "Комментарий не должен превышать 4000 символов")
            String comment
    ) {
    }
}
