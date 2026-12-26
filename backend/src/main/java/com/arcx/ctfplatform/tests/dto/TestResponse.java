package com.arcx.ctfplatform.tests.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;

public record TestResponse(
        UUID id,
        String title,
        String description,
        TestStatus status,
        Integer timeLimitMinutes,
        Integer passingScore,
        Integer questionsCount,
        UUID competitionId,
        Instant createdAt,
        Instant updatedAt,
        TestType type,
        Integer ktNumber,
        Integer maxScore,
        VisibilityScope visibilityScope,
        List<UUID> targetFlowIds,
        List<String> targetFlowNames,
        List<UUID> targetGroupIds,
        List<String> targetGroupNames,
        boolean requiredForCtfAccess,
        boolean showAnswersAfterSubmit,
        Instant answersVisibleUntil,
        int maxAttempts,
        int studentExtraAttempts
) {
    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt, TestType type,
                        Integer ktNumber, Integer maxScore, VisibilityScope visibilityScope,
                        List<UUID> targetFlowIds, List<String> targetFlowNames,
                        List<UUID> targetGroupIds, List<String> targetGroupNames,
                        boolean requiredForCtfAccess) {
        this(
                id,
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                createdAt,
                updatedAt,
                type,
                ktNumber,
                maxScore,
                visibilityScope,
                targetFlowIds,
                targetFlowNames,
                targetGroupIds,
                targetGroupNames,
                requiredForCtfAccess,
                true,
                null,
                1,
                0
        );
    }
    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt, TestType type,
                        Integer ktNumber, Integer maxScore, VisibilityScope visibilityScope,
                        List<UUID> targetFlowIds, List<String> targetFlowNames,
                        List<UUID> targetGroupIds, List<String> targetGroupNames) {
        this(
                id,
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                createdAt,
                updatedAt,
                type,
                ktNumber,
                maxScore,
                visibilityScope,
                targetFlowIds,
                targetFlowNames,
                targetGroupIds,
                targetGroupNames,
                false
        );
    }
    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt, TestType type,
                        Integer ktNumber, Integer maxScore) {
        this(
                id,
                title,
                description,
                status,
                timeLimitMinutes,
                passingScore,
                questionsCount,
                competitionId,
                createdAt,
                updatedAt,
                type,
                ktNumber,
                maxScore,
                VisibilityScope.ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList()
        );
    }

    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt, TestType type, Integer ktNumber) {
        this(id, title, description, status, timeLimitMinutes, passingScore, questionsCount, competitionId, createdAt, updatedAt, type, ktNumber, 0);
    }

    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt, TestType type) {
        this(id, title, description, status, timeLimitMinutes, passingScore, questionsCount, competitionId, createdAt, updatedAt, type, null, 0);
    }

    public TestResponse(UUID id, String title, String description, TestStatus status,
                        Integer timeLimitMinutes, Integer passingScore, Integer questionsCount,
                        UUID competitionId, Instant createdAt, Instant updatedAt) {
        this(id, title, description, status, timeLimitMinutes, passingScore, questionsCount, competitionId, createdAt, updatedAt, TestType.LECTURE, null, 0);
    }

    @Component
    public static class Mapper implements IMapping<Test, TestResponse> {
        @Override
        public TestResponse mapping(Test from) {
            if (from == null) {
                return null;
            }
            VisibilityScope scope = from.getVisibilityScope() != null ? from.getVisibilityScope() : VisibilityScope.ALL;
            return new TestResponse(
                    from.getId(),
                    from.getTitle(),
                    from.getDescription(),
                    from.getStatus(),
                    from.getTimeLimitMinutes(),
                    from.getPassingScore(),
                    from.getQuestionsCount(),
                    from.getCompetitionId(),
                    from.getCreatedAt(),
                    from.getUpdatedAt(),
                    from.getType() != null ? from.getType() : TestType.LECTURE,
                    from.getEffectiveKtNumber(),
                    0,
                    scope,
                    AudienceScope.extractFlowIds(from.getTargetFlows()),
                    AudienceScope.extractFlowNames(from.getTargetFlows()),
                    AudienceScope.extractGroupIds(from.getTargetGroups()),
                    AudienceScope.extractGroupNames(from.getTargetGroups()),
                    from.isRequiredForCtfAccess(),
                    from.isShowAnswersAfterSubmit(),
                    from.getAnswersVisibleUntil(),
                    from.getMaxAttempts() != null && from.getMaxAttempts() >= 1 ? from.getMaxAttempts() : 1,
                    0
            );
        }
    }
}
