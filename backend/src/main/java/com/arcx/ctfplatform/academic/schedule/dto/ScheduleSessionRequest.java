package com.arcx.ctfplatform.academic.schedule.dto;

import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ScheduleSessionRequest(
        @NotNull(message = "Область назначения обязательна")
        ScheduleScope scope,
        UUID groupId,
        UUID flowId,
        @NotNull(message = "Тип занятия обязателен")
        SessionType sessionType,
        @NotNull(message = "Номер занятия обязателен")
        @Min(value = AcademicGroup.MIN_ATTENDANCE_SESSIONS, message = "Номер занятия должен быть не меньше 1")
        @Max(value = AcademicGroup.MAX_ATTENDANCE_SESSIONS, message = "Номер занятия не должен превышать 30")
        Integer cycleNumber,
        @NotBlank(message = "Название занятия обязательно")
        @Size(max = 200, message = "Название занятия не должно превышать 200 символов")
        String title,
        @Size(max = 255, message = "Место проведения не должно превышать 255 символов")
        String location,
        @Size(max = 5000, message = "Описание не должно превышать 5000 символов")
        String description,
        @NotNull(message = "Время начала обязательно")
        Instant startsAt,
        @NotNull(message = "Время окончания обязательно")
        Instant endsAt,
        List<UUID> materialIds,
        Boolean notifyStudents
) {
}
