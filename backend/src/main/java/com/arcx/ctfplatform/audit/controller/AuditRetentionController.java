package com.arcx.ctfplatform.audit.controller;

import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.audit.service.AuditRetentionService;
import com.arcx.ctfplatform.audit.service.AuditRetentionService.CleanupRequest;
import com.arcx.ctfplatform.audit.service.AuditRetentionService.CleanupResultDto;
import com.arcx.ctfplatform.audit.service.AuditRetentionService.RetentionSettingsDto;
import com.arcx.ctfplatform.audit.service.AuditRetentionService.UpdateRetentionRequest;
import com.arcx.ctfplatform.users.entity.User;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/audit-logs")
@RequiredArgsConstructor
public class AuditRetentionController {

    private final AuditRetentionService auditRetentionService;

    @GetMapping("/retention")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RetentionSettingsDto> getRetentionSettings() {
        return ResponseEntity.ok(auditRetentionService.getSettings());
    }

    @PutMapping("/retention")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RetentionSettingsDto> updateRetentionSettings(
            @RequestBody UpdateRetentionRequest request,
            Authentication authentication,
            HttpServletRequest httpRequest
    ) {
        Actor actor = resolveActor(authentication);
        String ip = resolveClientIp(httpRequest);
        return ResponseEntity.ok(
                auditRetentionService.updateSettings(request, actor.id(), actor.username(), actor.role(), ip)
        );
    }

    @PostMapping("/cleanup")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CleanupResultDto> cleanupNow(
            @RequestBody(required = false) CleanupRequest request,
            Authentication authentication,
            HttpServletRequest httpRequest
    ) {
        Actor actor = resolveActor(authentication);
        String ip = resolveClientIp(httpRequest);
        CleanupRequest effectiveRequest = request != null
                ? request
                : new CleanupRequest(AuditRetentionService.MODE_OLDER_THAN_DAYS, null);
        return ResponseEntity.ok(
                auditRetentionService.cleanupNow(effectiveRequest, actor.id(), actor.username(), actor.role(), ip)
        );
    }

    private record Actor(UUID id, String username, String role) {
    }

    private static Actor resolveActor(Authentication authentication) {
        UUID actorId = null;
        String username = "ADMIN";
        String role = "ADMIN";
        if (authentication != null) {
            if (authentication.getPrincipal() instanceof User u) {
                actorId = u.getId();
                if (u.getUsername() != null && !u.getUsername().isBlank()) {
                    username = u.getUsername();
                } else if (u.getEmail() != null && !u.getEmail().isBlank()) {
                    username = u.getEmail();
                }
                if (u.getRole() != null) {
                    role = u.getRole().name();
                }
            } else if (authentication.getName() != null && !authentication.getName().isBlank()) {
                username = authentication.getName();
                if (authentication.getAuthorities() != null) {
                    role = authentication.getAuthorities().stream()
                            .filter(a -> a != null && a.getAuthority() != null)
                            .map(GrantedAuthority::getAuthority)
                            .map(a -> a.startsWith("ROLE_") ? a.substring(5) : a)
                            .findFirst()
                            .orElse("ADMIN");
                }
            }
        }
        return new Actor(actorId, username, role);
    }

    private static String resolveClientIp(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
