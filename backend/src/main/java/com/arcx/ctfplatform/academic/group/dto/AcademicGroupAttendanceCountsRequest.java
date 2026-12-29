package com.arcx.ctfplatform.academic.group.dto;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record AcademicGroupAttendanceCountsRequest(
        @NotNull(message = "Количество лекций обязательно")
        @Min(value = AcademicGroup.MIN_ATTENDANCE_SESSIONS, message = "Количество лекций должно быть не меньше 1")
        @Max(value = AcademicGroup.MAX_ATTENDANCE_SESSIONS, message = "Количество лекций не должно превышать 30")
        Integer lecturesCount,
        @NotNull(message = "Количество практик обязательно")
        @Min(value = AcademicGroup.MIN_ATTENDANCE_SESSIONS, message = "Количество практик должно быть не меньше 1")
        @Max(value = AcademicGroup.MAX_ATTENDANCE_SESSIONS, message = "Количество практик не должно превышать 30")
        Integer practicesCount
) {
}
