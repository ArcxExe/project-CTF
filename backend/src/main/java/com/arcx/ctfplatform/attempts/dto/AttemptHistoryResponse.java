package com.arcx.ctfplatform.attempts.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.UUID;

public record AttemptHistoryResponse(
    UUID attemptId,
    UUID taskId,
    String challengeTitle,
    boolean correct,
    Integer earnedPoints,
    Instant submittedAt,
    UUID competitionId,
    boolean testCompetition,
    String competitionTitle
) {
    public AttemptHistoryResponse(
        UUID attemptId,
        UUID taskId,
        String challengeTitle,
        boolean correct,
        Integer earnedPoints,
        Instant submittedAt
    ) {
        this(attemptId, taskId, challengeTitle, correct, earnedPoints, submittedAt, null, false, null);
    }

    public AttemptHistoryResponse(
        UUID attemptId,
        UUID taskId,
        String challengeTitle,
        boolean correct,
        Integer earnedPoints,
        Instant submittedAt,
        UUID competitionId,
        boolean testCompetition
    ) {
        this(attemptId, taskId, challengeTitle, correct, earnedPoints, submittedAt, competitionId, testCompetition, null);
    }

    public AttemptHistoryResponse {
        if (earnedPoints == null) {
            earnedPoints = 0;
        }
    }

    @JsonProperty("challengeId")
    public UUID getChallengeId() {
        return taskId;
    }
}
