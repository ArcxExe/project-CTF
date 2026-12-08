package com.arcx.ctfplatform.academic.dto;

import java.time.Instant;

public record CourseSettingsResponse(
        int ctfNorm,
        Instant updatedAt
) {
}
