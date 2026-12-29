package com.arcx.ctfplatform.challenges.hints;

import java.time.Instant;
import java.util.UUID;

public record AdminTaskHintResponse(
        UUID id,
        UUID taskId,
        int sortOrder,
        String title,
        String body,
        int penaltyPoints,
        Instant createdAt
) {
}
