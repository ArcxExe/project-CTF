package com.arcx.ctfplatform.competitions.dto;

import java.util.UUID;

public record RequiredTestAccessDto(
        UUID testId,
        String title,
        int passingScore,
        Double bestScore,
        String attemptStatus,
        boolean passed
) {
}
