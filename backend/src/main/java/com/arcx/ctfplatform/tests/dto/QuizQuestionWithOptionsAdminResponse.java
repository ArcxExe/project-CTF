package com.arcx.ctfplatform.tests.dto;

import java.util.List;

public record QuizQuestionWithOptionsAdminResponse(
        QuizQuestionAdminResponse question,
        List<QuizOptionAdminResponse> options
) {}
