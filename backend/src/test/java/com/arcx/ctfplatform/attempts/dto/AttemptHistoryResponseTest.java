package com.arcx.ctfplatform.attempts.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AttemptHistoryResponseTest {

    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    @Test
    void sixArgConstructorDefaultsCompetitionFieldsAndEarnedPoints() {
        UUID attemptId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        Instant submittedAt = Instant.parse("2026-12-26T10:00:00Z");

        AttemptHistoryResponse response = new AttemptHistoryResponse(
            attemptId,
            taskId,
            "Задание 1",
            false,
            null,
            submittedAt
        );

        assertEquals(attemptId, response.attemptId());
        assertEquals(taskId, response.taskId());
        assertEquals(taskId, response.getChallengeId());
        assertEquals("Задание 1", response.challengeTitle());
        assertFalse(response.correct());
        assertEquals(0, response.earnedPoints());
        assertEquals(submittedAt, response.submittedAt());
        assertNull(response.competitionId());
        assertFalse(response.testCompetition());
        assertNull(response.competitionTitle());
    }

    @Test
    void eightArgConstructorDefaultsCompetitionTitleToNull() {
        UUID attemptId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID competitionId = UUID.randomUUID();
        Instant submittedAt = Instant.parse("2026-12-26T10:00:00Z");

        AttemptHistoryResponse response = new AttemptHistoryResponse(
            attemptId,
            taskId,
            "Задание 2",
            true,
            10,
            submittedAt,
            competitionId,
            true
        );

        assertEquals(competitionId, response.competitionId());
        assertTrue(response.testCompetition());
        assertNull(response.competitionTitle());
    }

    @Test
    void nineArgConstructorPreservesCompetitionTitleAndSerializesJson() throws Exception {
        UUID attemptId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID competitionId = UUID.randomUUID();
        Instant submittedAt = Instant.parse("2026-12-26T10:00:00Z");

        AttemptHistoryResponse response = new AttemptHistoryResponse(
            attemptId,
            taskId,
            "Задание 3",
            true,
            null,
            submittedAt,
            competitionId,
            true,
            "Тренировочный CTF"
        );

        assertEquals(0, response.earnedPoints());
        assertEquals("Тренировочный CTF", response.competitionTitle());

        JsonNode json = objectMapper.readTree(objectMapper.writeValueAsString(response));
        assertEquals(taskId.toString(), json.get("challengeId").asString());
        assertEquals("Тренировочный CTF", json.get("competitionTitle").asString());
        assertTrue(json.get("testCompetition").asBoolean());
        assertEquals(0, json.get("earnedPoints").asInt());
    }
}
