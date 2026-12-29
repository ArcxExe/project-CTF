package com.arcx.ctfplatform.challenges.hints;

import java.time.Instant;
import java.util.UUID;

public record StudentTaskHintResponse(
        UUID id,
        UUID taskId,
        int sortOrder,
        String title,
        int penaltyPoints,
        boolean unlocked,
        String body,
        Instant unlockedAt
) {
}
