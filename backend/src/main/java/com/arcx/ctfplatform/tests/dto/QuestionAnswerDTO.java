package com.arcx.ctfplatform.tests.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record QuestionAnswerDTO(
        @NotNull(message = "questionId is required") UUID questionId,
        @Size(max = 100, message = "Too many answers for question") List<String> answers
) {}
