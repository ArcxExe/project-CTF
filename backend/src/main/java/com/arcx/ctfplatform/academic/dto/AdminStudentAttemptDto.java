package com.arcx.ctfplatform.academic.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminStudentAttemptDto(
        UUID id,
        UUID taskId,
        String taskTitle,
        UUID competitionId,
        String competitionTitle,
        String submittedFlag,
        boolean isCorrect,
        Integer scoreAwarded,
        Instant submittedAt,
        List<String> signals
) {}
