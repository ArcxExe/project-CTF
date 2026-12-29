package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class DuelService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final TimeProvider clock;
    private final DodepThemeService themes;
    private final SecureRandom random = new SecureRandom();

    public record Frame(int round, String turn, BasementDuel.Fighter player, BasementDuel.Fighter keeper,
                        boolean charged, String cuffed, int ms, Map<String, Object> phase) {}
    public record Reply(UUID cursor, List<Frame> frames) {}
    record Session(BasementDuel.State state, long readyAt, UUID previous, String action, Reply reply) {}

    @Transactional
    public Reply play(UUID user, UUID cursor, String action) {
        boolean start = "start".equals(action);
        if (start != (cursor == null)) throw stale();
        var state = new BasementDuel.State();
        if (!start) {
            String saved = jdbc.queryForList("SELECT session_data FROM dodep_duels WHERE user_id = ? FOR UPDATE",
                    String.class, user).stream().findFirst().orElseThrow(DuelService::stale);
            Session session;
            try {
                session = json.readValue(saved, Session.class);
            } catch (JacksonException ex) {
                log.warn("Failed to read duel session for user {}", user, ex);
                throw stale();
            }
            // Return the same animation after a lost response, without drawing or awarding twice.
            if (cursor.equals(session.previous) && action.equals(session.action)) return session.reply;
            if (!cursor.equals(session.reply.cursor)) throw stale();
            if (clock.now().toEpochMilli() < session.readyAt) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Ещё не ваш ход");
            }
            state = session.state;
        }
        var frames = new BasementDuel(state, random).play(action);
        var reply = new Reply(UUID.randomUUID(), frames);
        long readyAt = clock.now().toEpochMilli() + frames.stream().mapToLong(Frame::ms).sum();
        var updated = new Session(state, readyAt, cursor, action, reply);
        String serialized;
        try {
            serialized = json.writeValueAsString(updated);
        } catch (JacksonException ex) {
            log.error("Failed to save duel session for user {}", user, ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Не удалось обработать дуэль", ex);
        }
        jdbc.update("""
                INSERT INTO dodep_duels (user_id, session_data) VALUES (?, ?)
                ON CONFLICT (user_id) DO UPDATE SET session_data = EXCLUDED.session_data
                """, user, serialized);
        if (state.victory()) themes.awardNight(user);
        return reply;
    }

    private static ResponseStatusException stale() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Дуэль уже изменилась");
    }
}
