package com.arcx.ctfplatform.attempts.dto;

public record FlagRateLimitStatusDto(
        int remainingAttemptsMinute,
        int maxAttemptsMinute,
        int remainingAttemptsHour,
        int maxAttemptsHour,
        long retryAfterSeconds
) {
}
