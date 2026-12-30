package com.arcx.ctfplatform.tests.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;

public record TestRequest(
        @NotBlank @Size(max = 200) String title,
        String description,
        @NotNull TestStatus status,
        @NotNull @Min(0) Integer timeLimitMinutes,
        @Min(0) Integer passingScore,
        @Min(0) Integer questionsCount,
        UUID competitionId,
        TestType type,
        @Min(1) @Max(12) Integer ktNumber,
        VisibilityScope visibilityScope,
        List<UUID> targetFlowIds,
        List<UUID> targetGroupIds,
        Boolean requiredForCtfAccess,
        Boolean showAnswersAfterSubmit,
        Instant answersVisibleUntil,
        @Min(1) @Max(100) Integer maxAttempts
) {
    public TestRequest(String title, String description, TestStatus status,
                       Integer timeLimitMinutes, Integer passingScore,
                       Integer questionsCount, UUID competitionId, TestType type, Integer ktNumber,
                       VisibilityScope visibilityScope, List<UUID> targetFlowIds, List<UUID> targetGroupIds,
                       Boolean requiredForCtfAccess) {
        this(
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                type,
                ktNumber,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                requiredForCtfAccess,
                Boolean.TRUE,
                null,
                1
        );
    }
    public TestRequest(String title, String description, TestStatus status,
                       Integer timeLimitMinutes, Integer passingScore,
                       Integer questionsCount, UUID competitionId, TestType type, Integer ktNumber,
                       VisibilityScope visibilityScope, List<UUID> targetFlowIds, List<UUID> targetGroupIds) {
        this(
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                type,
                ktNumber,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                Boolean.FALSE
        );
    }

    public TestRequest(String title, String description, TestStatus status,
                       Integer timeLimitMinutes, Integer passingScore,
                       Integer questionsCount, UUID competitionId, TestType type, Integer ktNumber) {
        this(
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                type,
                ktNumber,
                VisibilityScope.ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                Boolean.FALSE
        );
    }

    public TestRequest(String title, String description, TestStatus status,
                       Integer timeLimitMinutes, Integer passingScore,
                       Integer questionsCount, UUID competitionId, TestType type) {
        this(title, description, status, timeLimitMinutes, passingScore, questionsCount, competitionId, type, null);
    }

    public TestRequest(String title, String description, TestStatus status,
                       Integer timeLimitMinutes, Integer passingScore,
                       Integer questionsCount, UUID competitionId) {
        this(title, description, status, timeLimitMinutes, passingScore, questionsCount, competitionId, TestType.LECTURE, null);
    }
}
