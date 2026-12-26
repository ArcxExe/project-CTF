package com.arcx.ctfplatform.competitions.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;

public record CompetitionRequest(
        @NotBlank String title,
        String description,
        Instant startDate,
        Instant endDate,
        @NotNull CompetitionStatus status,
        boolean sumTestPoints,
        boolean leaderboardHidden,
        List<UUID> hiddenStudentIds,
        VisibilityScope visibilityScope,
        List<UUID> targetFlowIds,
        List<UUID> targetGroupIds,
        List<UUID> taskIds,
        boolean testMode
) {
    public CompetitionRequest(
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            VisibilityScope visibilityScope,
            List<UUID> targetFlowIds,
            List<UUID> targetGroupIds,
            List<UUID> taskIds
    ) {
        this(
                title,
                description,
                startDate,
                endDate,
                status,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                taskIds,
                false
        );
    }

    public CompetitionRequest(
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            VisibilityScope visibilityScope,
            List<UUID> targetFlowIds,
            List<UUID> targetGroupIds,
            boolean testMode
    ) {
        this(
                title,
                description,
                startDate,
                endDate,
                status,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                null,
                testMode
        );
    }

    public CompetitionRequest(
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds,
            VisibilityScope visibilityScope,
            List<UUID> targetFlowIds,
            List<UUID> targetGroupIds
    ) {
        this(
                title,
                description,
                startDate,
                endDate,
                status,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                null,
                false
        );
    }

    public CompetitionRequest(
            String title,
            String description,
            Instant startDate,
            Instant endDate,
            CompetitionStatus status,
            boolean sumTestPoints,
            boolean leaderboardHidden,
            List<UUID> hiddenStudentIds
    ) {
        this(
                title,
                description,
                startDate,
                endDate,
                status,
                sumTestPoints,
                leaderboardHidden,
                hiddenStudentIds,
                VisibilityScope.ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                null,
                false
        );
    }
}
