package com.arcx.ctfplatform.attempts.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AttemptHistoryResponseTest {

    private final ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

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
        assertEquals(taskId.toString(), json.get("challengeId").asText());
        assertEquals("Тренировочный CTF", json.get("competitionTitle").asText());
        assertTrue(json.get("testCompetition").asBoolean());
        assertEquals(0, json.get("earnedPoints").asInt());
    }
}
