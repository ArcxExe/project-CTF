package com.arcx.ctfplatform.audit.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.audit.entity.AuditLog;
import com.arcx.ctfplatform.audit.service.AuditLogQueryService;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/audit-logs")
@RequiredArgsConstructor
public class AuditLogController {

    public static final int DEFAULT_PAGE_SIZE = AuditLogQueryService.DEFAULT_PAGE_SIZE;
    public static final int MAX_PAGE_SIZE = AuditLogQueryService.MAX_PAGE_SIZE;

    private final AuditLogQueryService auditLogQueryService;

    public record AuditLogDto(
            UUID id,
            Instant timestamp,
            UUID userId,
            String username,
            String user,
            String actorFullName,
            String actorGroupName,
            String role,
            String actionType,
            String action,
            String targetObject,
            String target,
            String targetLabel,
            String oldValue,
            String newValue,
            String details,
            String ipAddress,
            String ip
    ) {
        public static AuditLogDto from(AuditLog log) {
            return from(log, null, null, null);
        }

        public static AuditLogDto from(
                AuditLog log,
                String actorFullName,
                String actorGroupName,
                String targetLabel
        ) {
            String uname = log.getUsername() != null ? log.getUsername() : "system";
            String act = log.getActionType() != null ? log.getActionType() : "";
            String tgt = log.getTargetObject() != null ? log.getTargetObject() : "";
            String oldVal = log.getOldValue();
            String newVal = log.getNewValue();
            String det;
            if (oldVal != null && !oldVal.isBlank() && newVal != null && !newVal.isBlank()) {
                det = oldVal + " -> " + newVal;
            } else if (oldVal != null && !oldVal.isBlank()) {
                det = oldVal;
            } else if (newVal != null && !newVal.isBlank()) {
                det = newVal;
            } else {
                det = "";
            }
            String ipAddr = log.getIpAddress() != null ? log.getIpAddress() : "";
            return new AuditLogDto(
                    log.getId(),
                    log.getTimestamp(),
                    log.getUserId(),
                    uname,
                    uname,
                    actorFullName,
                    actorGroupName,
                    log.getRole(),
                    act,
                    act,
                    tgt,
                    tgt,
                    targetLabel,
                    oldVal,
                    newVal,
                    det,
                    ipAddr,
                    ipAddr
            );
        }
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    @Transactional(readOnly = true)
    public ResponseEntity<Page<AuditLogDto>> getAll(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "100") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String role,
            @RequestParam(required = false) String actionType,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to
    ) {
        Page<AuditLogDto> result = auditLogQueryService.search(page, size, search, role, actionType, from, to);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/actions")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    @Transactional(readOnly = true)
    public ResponseEntity<List<String>> getActionTypes() {
        return ResponseEntity.ok(auditLogQueryService.getDistinctActionTypes());
    }
}
