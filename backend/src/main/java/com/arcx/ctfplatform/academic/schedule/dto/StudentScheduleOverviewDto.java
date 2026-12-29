package com.arcx.ctfplatform.academic.schedule.dto;

import java.util.List;

public record StudentScheduleOverviewDto(
        int lecturesCount,
        int practicesCount,
        String groupName,
        String flowName,
        List<ScheduleSessionDto> sessions
) {
}
