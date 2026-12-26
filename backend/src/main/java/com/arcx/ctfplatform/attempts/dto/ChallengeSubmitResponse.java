package com.arcx.ctfplatform.attempts.dto;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonProperty;

public record ChallengeSubmitResponse(
        UUID challengeId,
        @JsonProperty("isCorrect") boolean isCorrect,
        String message,
        int pointsAdded,
        FlagRateLimitStatusDto rateLimit
) {
    public ChallengeSubmitResponse(boolean isCorrect, String message) {
        this(null, isCorrect, message, 0, null);
    }

    public ChallengeSubmitResponse(UUID challengeId, boolean isCorrect, String message, int pointsAdded) {
        this(challengeId, isCorrect, message, pointsAdded, null);
    }

    @JsonProperty("correct")
    public boolean getCorrect() {
        return isCorrect;
    }
}
