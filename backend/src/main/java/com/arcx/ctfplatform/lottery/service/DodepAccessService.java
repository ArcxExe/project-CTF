package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.User;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class DodepAccessService {
    private final JdbcTemplate jdbc;
    private final AuditService auditService;
    // The single backend process serves frequent game polls without another query per request.
    private volatile boolean enabled;

    public DodepAccessService(JdbcTemplate jdbc) {
        this(jdbc, null);
    }

    @Autowired
    public DodepAccessService(JdbcTemplate jdbc, @Autowired(required = false) AuditService auditService) {
        this.jdbc = jdbc;
        this.auditService = auditService;
        enabled = Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT enabled FROM dodep_access WHERE id = 1", Boolean.class));
    }

    public boolean isEnabled() {
        return enabled;
    }

    public synchronized void setEnabled(boolean value) {
        setEnabled(value, null);
    }

    public synchronized void setEnabled(boolean value, Authentication auth) {
        boolean previous = enabled;
        if (jdbc.update("UPDATE dodep_access SET enabled = ? WHERE id = 1", value) != 1) {
            throw new IllegalStateException("Не удалось сохранить доступ к Додепу");
        }
        enabled = value;
        if (auditService != null) {
            UUID actorId = null;
            String username = "ADMIN";
            String role = "ADMIN";
            if (auth != null) {
                if (auth.getPrincipal() instanceof User u) {
                    actorId = u.getId();
                    if (u.getUsername() != null && !u.getUsername().isBlank()) {
                        username = u.getUsername();
                    }
                    if (u.getRole() != null) {
                        role = u.getRole().name();
                    }
                } else {
                    if (auth.getName() != null && !auth.getName().isBlank()) {
                        username = auth.getName();
                    }
                    if (auth.getAuthorities() != null && !auth.getAuthorities().isEmpty()) {
                        String authority = auth.getAuthorities().iterator().next().getAuthority();
                        if (authority != null && !authority.isBlank()) {
                            role = authority.startsWith("ROLE_") ? authority.substring(5) : authority;
                        }
                    }
                }
            }
            auditService.logEvent(
                    actorId,
                    username,
                    role,
                    "DODEP_ACCESS_TOGGLE",
                    "DODEP:1",
                    "enabled=" + previous,
                    "enabled=" + value,
                    null
            );
        }
    }
}
