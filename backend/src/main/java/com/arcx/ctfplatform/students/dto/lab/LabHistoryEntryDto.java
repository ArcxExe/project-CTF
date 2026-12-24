package com.arcx.ctfplatform.students.dto.lab;

import java.time.Instant;
import java.util.UUID;

public record LabHistoryEntryDto(
        UUID id,
        int labNumber,
        String source,
        Double oldScore,
        Double newScore,
        double delta,
        Boolean oldAccepted,
        Boolean newAccepted,
        String reason,
        UUID actorUserId,
        String actorName,
        Instant createdAt
) {
}
