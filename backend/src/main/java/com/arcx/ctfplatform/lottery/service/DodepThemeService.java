package com.arcx.ctfplatform.lottery.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DodepThemeService {
    private final JdbcTemplate jdbc;

    public String current(UUID userId) {
        return jdbc.queryForList("SELECT theme FROM dodep_themes WHERE user_id = ?", String.class, userId)
                .stream().findFirst().orElse(null);
    }

    // Called inside the transaction that resolves the winning move.
    void awardNight(UUID userId) {
        jdbc.update("INSERT INTO dodep_themes (user_id, theme) VALUES (?, 'night') ON CONFLICT (user_id) DO NOTHING",
                userId);
    }

    public void select(UUID userId, String theme) {
        if (jdbc.update("UPDATE dodep_themes SET theme = ? WHERE user_id = ?", theme, userId) != 1) {
            throw new AccessDeniedException("Ночная тема ещё не открыта");
        }
    }
}
