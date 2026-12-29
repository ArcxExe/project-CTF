package com.arcx.ctfplatform.academic.attendance.dto;

import java.util.UUID;

import com.arcx.ctfplatform.academic.attendance.entity.SessionType;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * Request to confirm all student self-marked ("О") cells as PRESENT for a group session.
 */
public record AttendanceConfirmSelfMarkedRequest(
        @NotNull(message = "Group ID is required")
        UUID groupId,
        @NotNull SessionType sessionType,
        @NotNull @Min(1) @Max(30) Integer cycleNumber
) {
}
