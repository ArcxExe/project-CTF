package com.arcx.ctfplatform.common.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;
import java.util.Map;

@Getter
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ApiErrorResponse {

    private final Instant timestamp;
    private final int status;
    private final String error;
    private final String message;
    private final String path;
    private final Map<String, String> validationErrors;
    private final Long retryAfterSeconds;
    private final Integer remainingAttemptsMinute;
    private final Integer maxAttemptsMinute;
    private final Integer remainingAttemptsHour;
    private final Integer maxAttemptsHour;
}
