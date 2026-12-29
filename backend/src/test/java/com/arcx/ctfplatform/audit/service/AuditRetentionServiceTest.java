package com.arcx.ctfplatform.audit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.arcx.ctfplatform.audit.entity.AuditRetentionSettings;
import com.arcx.ctfplatform.audit.repository.AuditLogRepository;
import com.arcx.ctfplatform.audit.repository.AuditRetentionSettingsRepository;

@ExtendWith(MockitoExtension.class)
class AuditRetentionServiceTest {

    @Mock
    private AuditRetentionSettingsRepository settingsRepository;

    @Mock
    private AuditLogRepository auditLogRepository;

    @Mock
    private AuditService auditService;

    private AuditRetentionService service;

    @BeforeEach
    void setUp() {
        service = new AuditRetentionService(settingsRepository, auditLogRepository, auditService);
    }

    @Test
    @DisplayName("updateSettings validates retentionDays range, persists settings, and logs AUDIT_RETENTION_UPDATE")
    void updateSettingsValidatesAndSaves() {
        UUID actorId = UUID.randomUUID();
        assertThatThrownBy(() -> service.updateSettings(
                new AuditRetentionService.UpdateRetentionRequest(true, 0),
                actorId, "admin", "ADMIN", "127.0.0.1"
        )).isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> service.updateSettings(
                new AuditRetentionService.UpdateRetentionRequest(true, 4000),
                actorId, "admin", "ADMIN", "127.0.0.1"
        )).isInstanceOf(IllegalArgumentException.class);

        AuditRetentionSettings existing = AuditRetentionSettings.builder()
                .id((short) 1)
                .autoCleanupEnabled(false)
                .retentionDays(180)
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));
        when(settingsRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        AuditRetentionService.RetentionSettingsDto updated = service.updateSettings(
                new AuditRetentionService.UpdateRetentionRequest(true, 90),
                actorId, "admin", "ADMIN", "10.0.0.1"
        );

        assertThat(updated.autoCleanupEnabled()).isTrue();
        assertThat(updated.retentionDays()).isEqualTo(90);
        verify(auditService).logEvent(
                eq(actorId),
                eq("admin"),
                eq("ADMIN"),
                eq("AUDIT_RETENTION_UPDATE"),
                eq("AUDIT_RETENTION"),
                eq("auto=false, days=180"),
                eq("auto=true, days=90"),
                eq("10.0.0.1")
        );
    }

    @Test
    @DisplayName("cleanupNow with OLDER_THAN_DAYS deletes old logs, updates metadata, and logs AUDIT_LOG_CLEANUP")
    void cleanupNowOlderThanDays() {
        UUID actorId = UUID.randomUUID();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.empty());
        when(auditLogRepository.deleteByTimestampBefore(any(Instant.class))).thenReturn(15);
        when(settingsRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        AuditRetentionService.CleanupResultDto result = service.cleanupNow(
                new AuditRetentionService.CleanupRequest("OLDER_THAN_DAYS", 30),
                actorId, "admin", "ADMIN", "10.0.0.2"
        );

        assertThat(result.deletedCount()).isEqualTo(15);
        assertThat(result.mode()).isEqualTo("OLDER_THAN_DAYS");
        assertThat(result.olderThanDays()).isEqualTo(30);
        verify(auditLogRepository).deleteByTimestampBefore(any(Instant.class));
        verify(auditService).logEvent(
                eq(actorId),
                eq("admin"),
                eq("ADMIN"),
                eq("AUDIT_LOG_CLEANUP"),
                eq("AUDIT_LOGS"),
                isNull(),
                contains("30 дн."),
                eq("10.0.0.2")
        );
    }

    @Test
    @DisplayName("cleanupNow with ALL deletes all logs and records AUDIT_LOG_CLEANUP meta-entry")
    void cleanupNowAll() {
        UUID actorId = UUID.randomUUID();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.empty());
        when(auditLogRepository.deleteAllLogs()).thenReturn(42);
        when(settingsRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        AuditRetentionService.CleanupResultDto result = service.cleanupNow(
                new AuditRetentionService.CleanupRequest("ALL", null),
                actorId, "admin", "ADMIN", "10.0.0.3"
        );

        assertThat(result.deletedCount()).isEqualTo(42);
        assertThat(result.mode()).isEqualTo("ALL");
        assertThat(result.olderThanDays()).isNull();
        verify(auditLogRepository).deleteAllLogs();
        verify(auditService).logEvent(
                eq(actorId),
                eq("admin"),
                eq("ADMIN"),
                eq("AUDIT_LOG_CLEANUP"),
                eq("AUDIT_LOGS"),
                isNull(),
                contains("42"),
                eq("10.0.0.3")
        );
    }

    @Test
    @DisplayName("runScheduledCleanup skips when disabled, logs SYSTEM entry only when rows deleted")
    void runScheduledCleanupBehavior() {
        AuditRetentionSettings disabled = AuditRetentionSettings.builder()
                .id((short) 1)
                .autoCleanupEnabled(false)
                .retentionDays(180)
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(disabled));

        assertThat(service.runScheduledCleanup()).isZero();
        verify(auditLogRepository, never()).deleteByTimestampBefore(any());
        verify(auditService, never()).logEvent(any(), any(), any(), any(), any(), any(), any(), any());

        AuditRetentionSettings enabled = AuditRetentionSettings.builder()
                .id((short) 1)
                .autoCleanupEnabled(true)
                .retentionDays(90)
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(enabled));
        when(settingsRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(auditLogRepository.deleteByTimestampBefore(any(Instant.class))).thenReturn(0);

        assertThat(service.runScheduledCleanup()).isZero();
        verify(auditService, never()).logEvent(any(), any(), any(), any(), any(), any(), any(), any());

        when(auditLogRepository.deleteByTimestampBefore(any(Instant.class))).thenReturn(7);
        assertThat(service.runScheduledCleanup()).isEqualTo(7);
        verify(auditService).logEvent(
                isNull(),
                eq("SYSTEM"),
                eq("SYSTEM"),
                eq("AUDIT_LOG_CLEANUP"),
                eq("AUDIT_LOGS"),
                isNull(),
                contains("7"),
                isNull()
        );
    }
}
