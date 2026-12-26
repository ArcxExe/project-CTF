package com.arcx.ctfplatform.attempts.exception;

import com.arcx.ctfplatform.attempts.dto.FlagRateLimitStatusDto;

public class FlagRateLimitException extends RuntimeException {

    private final FlagRateLimitStatusDto rateLimitStatus;

    public FlagRateLimitException(String message, FlagRateLimitStatusDto rateLimitStatus) {
        super(message);
        this.rateLimitStatus = rateLimitStatus;
    }

    public FlagRateLimitStatusDto getRateLimitStatus() {
        return rateLimitStatus;
    }
}
