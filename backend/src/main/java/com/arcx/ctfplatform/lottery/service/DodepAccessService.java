package com.arcx.ctfplatform.lottery.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class DodepAccessService {
    private final JdbcTemplate jdbc;
    // The single backend process serves frequent game polls without another query per request.
    private volatile boolean enabled;

    public DodepAccessService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        enabled = Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT enabled FROM dodep_access WHERE id = 1", Boolean.class));
    }

    public boolean isEnabled() {
        return enabled;
    }

    public synchronized void setEnabled(boolean value) {
        if (jdbc.update("UPDATE dodep_access SET enabled = ? WHERE id = 1", value) != 1) {
            throw new IllegalStateException("Не удалось сохранить доступ к Додепу");
        }
        enabled = value;
    }
}
