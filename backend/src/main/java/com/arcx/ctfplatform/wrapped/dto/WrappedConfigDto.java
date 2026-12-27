package com.arcx.ctfplatform.wrapped.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record WrappedConfigDto(
        boolean enabled,
        String periodTitle,
        Instant periodFrom,
        Instant periodTo,
        String visibilityScope,
        List<UUID> targetFlowIds,
        List<UUID> targetGroupIds,
        boolean includeCasino,
        boolean showDashboardBanner,
        String teacherNote,
        Instant updatedAt
) {
}
