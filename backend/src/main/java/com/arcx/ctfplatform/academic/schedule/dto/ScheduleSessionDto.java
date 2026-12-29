package com.arcx.ctfplatform.academic.schedule.dto;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ScheduleSessionDto(
        UUID id,
        ScheduleScope scope,
        UUID groupId,
        String groupName,
        UUID flowId,
        String flowName,
        SessionType sessionType,
        int cycleNumber,
        String title,
        String location,
        String description,
        Instant startsAt,
        Instant endsAt,
        List<ScheduleMaterialRefDto> materials,
        AttendanceStatus myAttendanceStatus,
        Instant mySelfMarkedAt,
        boolean canCheckIn,
        boolean canCancelCheckIn,
        boolean isOngoing,
        Instant checkInOpensAt,
        Integer selfMarkedCount,
        Integer presentCount
) {
}
