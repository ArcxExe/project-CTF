package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.List;
import java.util.Map;
import java.util.UUID;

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
        try {
            boolean start = "start".equals(action);
            if (start != (cursor == null)) throw stale();
            var state = new BasementDuel.State();
            if (!start) {
                String saved = jdbc.queryForList("SELECT session_data FROM dodep_duels WHERE user_id = ? FOR UPDATE",
                        String.class, user).stream().findFirst().orElseThrow(DuelService::stale);
                var session = json.readValue(saved, Session.class);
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
            jdbc.update("""
                    INSERT INTO dodep_duels (user_id, session_data) VALUES (?, ?)
                    ON CONFLICT (user_id) DO UPDATE SET session_data = EXCLUDED.session_data
                    """, user, json.writeValueAsString(updated));
            if (state.victory()) themes.awardNight(user);
            return reply;
        } catch (JacksonException ex) {
            throw new IllegalStateException("Не удалось обработать дуэль", ex);
        }
    }

    private static ResponseStatusException stale() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Дуэль уже изменилась");
    }
}
