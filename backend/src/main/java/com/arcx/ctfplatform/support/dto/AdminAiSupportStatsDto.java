package com.arcx.ctfplatform.support.dto;

import java.time.Instant;

public record AdminAiSupportStatsDto(
        long messagesToday,
        long messagesTotal,
        long activeUsersToday,
        String lastError,
        Instant lastErrorAt
) {
}
