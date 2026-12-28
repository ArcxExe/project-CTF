package com.arcx.ctfplatform.lottery.service;

import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "BLACKJACK_TEST_PORT", matches = "[0-9]+")
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${BLACKJACK_TEST_PORT}/ctf_blackjack_test",
        "spring.datasource.username=ctf_user", "spring.datasource.password=blackjack-local-test-only",
        "app.security.jwt.secret=YmxhY2tqYWNrLXRlc3Qtb25seS1ub3QtYS1yZWFsLXNlY3JldA=="
})
@Transactional
class DuelPostgresTest {
    @Autowired DuelService duels;
    @Autowired DodepThemeService themes;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;

    @Test
    void winningMoveCommitsOnlyForItsOwnerAndPreservesAnExistingPreference() throws Exception {
        UUID user = UUID.randomUUID();
        db.update("""
                INSERT INTO users(id,username,email,password_hash,role)
                VALUES (?, 'duel-test','duel@test.invalid','unused','STUDENT')
                """, user);
        assertThat(themes.current(user)).isNull();
        var opening = duels.play(user, null, "start");
        assertThatThrownBy(() -> duels.play(user, opening.cursor(), "opponent"))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(themes.current(user)).isNull();

        // A deterministic position just before the final move.
        var state = new BasementDuel.State();
        state.round = 3;
        state.turn = "player";
        state.keeper = state.player = new BasementDuel.Fighter(1, List.of());
        state.drum = List.of("live");
        state.memory = Collections.singletonList(null);
        for (String expected : List.of("night", "classic")) {
            UUID cursor = UUID.randomUUID();
            var session = new DuelService.Session(state, 0, null, "self", new DuelService.Reply(cursor, List.of()));
            db.update("UPDATE dodep_duels SET session_data = ? WHERE user_id = ?", json.writeValueAsString(session), user);
            assertThatThrownBy(() -> duels.play(UUID.randomUUID(), cursor, "opponent"))
                    .isInstanceOf(ResponseStatusException.class);
            var result = duels.play(user, cursor, "opponent");
            assertThat(result.frames().getLast().phase()).containsEntry("kind", "end");
            assertThat(duels.play(user, cursor, "opponent")).isEqualTo(result);
            assertThat(themes.current(user)).isEqualTo(expected);
            themes.select(user, "classic");
        }
    }
}
