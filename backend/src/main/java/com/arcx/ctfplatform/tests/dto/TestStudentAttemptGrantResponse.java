package com.arcx.ctfplatform.tests.dto;

import java.time.Instant;
import java.util.UUID;

public record TestStudentAttemptGrantResponse(
        UUID studentId,
        String studentName,
        String studentCode,
        String groupName,
        int extraAttempts,
        int usedAttempts,
        int allowedAttempts,
        Instant updatedAt
) {
}
