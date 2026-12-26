package com.arcx.ctfplatform.competitions.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;

public record CompetitionResponse(
        UUID id,
        String title,
        String description,
        Instant startDate,
        Instant endDate,
        CompetitionStatus status,
        Instant createdAt,
        boolean sumTestPoints,
        boolean leaderboardHidden,
        List<UUID> hiddenStudentIds,
        List<CtfTaskResponse> tasks,
        List<UUID> taskIds,
        int tasksCount,
        VisibilityScope visibilityScope,
        List<UUID> targetFlowIds,
        List<String> targetFlowNames,
        List<UUID> targetGroupIds,
        List<String> targetGroupNames,
        boolean testMode,
        boolean accessLocked,
        List<RequiredTestAccessDto> requiredTests
) {
    public CompetitionResponse(
            UUID id,
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            Instant createdAt,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            List<CtfTaskResponse> tasks,
            List<UUID> taskIds,
            int tasksCount,
            VisibilityScope visibilityScope,
            List<UUID> targetFlowIds,
            List<String> targetFlowNames,
            List<UUID> targetGroupIds,
            List<String> targetGroupNames,
            boolean testMode
    ) {
        this(
                id,
                title,
                description,
                startDate,
                endDate,
                status,
                createdAt,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                tasks,
                taskIds,
                tasksCount,
                visibilityScope,
                targetFlowIds,
                targetFlowNames,
                targetGroupIds,
                targetGroupNames,
                testMode,
                false,
                Collections.emptyList()
        );
    }
    public CompetitionResponse(
            UUID id,
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            Instant createdAt,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            List<CtfTaskResponse> tasks,
            List<UUID> taskIds,
            int tasksCount,
            VisibilityScope visibilityScope,
            List<UUID> targetFlowIds,
            List<String> targetFlowNames,
            List<UUID> targetGroupIds,
            List<String> targetGroupNames
    ) {
        this(
                id,
                title,
                description,
                startDate,
                endDate,
                status,
                createdAt,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                tasks,
                taskIds,
                tasksCount,
                visibilityScope,
                targetFlowIds,
                targetFlowNames,
                targetGroupIds,
                targetGroupNames,
                false
        );
    }

    public CompetitionResponse(
            UUID id,
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            Instant createdAt,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            List<CtfTaskResponse> tasks,
            List<UUID> taskIds,
            int tasksCount
    ) {
        this(
                id,
                title,
                description,
                startDate,
                endDate,
                status,
                createdAt,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                tasks,
                taskIds,
                tasksCount,
                VisibilityScope.ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                false
        );
    }

    public CompetitionResponse(
            UUID id,
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            Instant createdAt,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            List<CtfTaskResponse> tasks
    ) {
        this(
                id,
                title,
                description,
                startDate,
                endDate,
                status,
                createdAt,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                tasks,
                tasks != null
                        ? tasks.stream().filter(Objects::nonNull).map(CtfTaskResponse::id).filter(Objects::nonNull).toList()
                        : Collections.emptyList(),
                tasks != null ? tasks.size() : 0,
                VisibilityScope.ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                false
        );
    }

    @Component
    public static class Mapper implements IMapping<Competition, CompetitionResponse> {

        private final CtfTaskResponse.Mapper taskMapper = new CtfTaskResponse.Mapper();

        @Override
        public CompetitionResponse mapping(Competition from) {
            if (from == null) {
                return null;
            }

            List<CtfTaskResponse> taskResponses = from.getTasks() != null
                    ? from.getTasks().stream().map(taskMapper::mapping).collect(Collectors.toList())
                    : Collections.emptyList();
            List<UUID> taskIds = taskResponses.stream()
                    .filter(Objects::nonNull)
                    .map(CtfTaskResponse::id)
                    .filter(Objects::nonNull)
                    .toList();

            VisibilityScope scope = from.getVisibilityScope() != null ? from.getVisibilityScope() : VisibilityScope.ALL;
            List<UUID> targetFlowIds = AudienceScope.extractFlowIds(from.getTargetFlows());
            List<String> targetFlowNames = AudienceScope.extractFlowNames(from.getTargetFlows());
            List<UUID> targetGroupIds = AudienceScope.extractGroupIds(from.getTargetGroups());
            List<String> targetGroupNames = AudienceScope.extractGroupNames(from.getTargetGroups());

            return new CompetitionResponse(
                    from.getId(),
                    from.getTitle(),
                    from.getDescription(),
                    from.getStartDate(),
                    from.getEndDate(),
                    from.getStatus(),
                    from.getCreatedAt(),
                    from.isSumTestPoints(),
                    from.isLeaderboardHidden(),
                    from.getHiddenStudentIds(),
                    taskResponses,
                    taskIds,
                    taskResponses.size(),
                    scope,
                    targetFlowIds,
                    targetFlowNames,
                    targetGroupIds,
                    targetGroupNames,
                    from.isTestMode(),
                    false,
                    Collections.emptyList()
            );
        }
    }
}
