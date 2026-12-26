package com.arcx.ctfplatform.tests.dto;

public record GrantAttemptRequest(
        Integer delta,
        Integer extraAttempts
) {
}
