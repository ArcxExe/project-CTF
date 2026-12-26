package com.arcx.ctfplatform.attempts.dto;

import java.util.UUID;

import jakarta.validation.constraints.NotBlank;

public record SubmitFlagRequest(
        @NotBlank String flag,
        UUID competitionId
) {
    public SubmitFlagRequest(String flag) {
        this(flag, null);
    }
}
