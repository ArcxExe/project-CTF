package com.arcx.ctfplatform.wrapped.dto;

public record WrappedTelegramSendResponse(
        boolean queued,
        long retryAfterSeconds,
        String message
) {
}
