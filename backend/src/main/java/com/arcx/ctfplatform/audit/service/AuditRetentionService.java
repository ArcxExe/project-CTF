package com.arcx.ctfplatform.audit.service;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.audit.entity.AuditRetentionSettings;
import com.arcx.ctfplatform.audit.repository.AuditLogRepository;
import com.arcx.ctfplatform.audit.repository.AuditRetentionSettingsRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuditRetentionService {

    public static final short SINGLETON_ID = AuditRetentionSettings.SINGLETON_ID;
    public static final int DEFAULT_RETENTION_DAYS = AuditRetentionSettings.DEFAULT_RETENTION_DAYS;
    public static final int MIN_RETENTION_DAYS = 1;
    public static final int MAX_RETENTION_DAYS = 3650;
    public static final String MODE_OLDER_THAN_DAYS = "OLDER_THAN_DAYS";
    public static final String MODE_ALL = "ALL";

    private final AuditRetentionSettingsRepository settingsRepository;
    private final AuditLogRepository auditLogRepository;
    private final AuditService auditService;

    public record RetentionSettingsDto(
            boolean autoCleanupEnabled,
            int retentionDays,
            Instant lastCleanupAt,
            long lastDeletedCount,
            Instant updatedAt
    ) {
        static RetentionSettingsDto from(AuditRetentionSettings s) {
            return new RetentionSettingsDto(
                    s.isAutoCleanupEnabled(),
                    s.getRetentionDays(),
                    s.getLastCleanupAt(),
                    s.getLastDeletedCount(),
                    s.getUpdatedAt()
            );
        }
    }

    public record UpdateRetentionRequest(
            boolean autoCleanupEnabled,
            int retentionDays
    ) {
    }

    public record CleanupRequest(
            String mode,
            Integer olderThanDays
    ) {
    }

    public record CleanupResultDto(
            long deletedCount,
            String mode,
            Integer olderThanDays,
            Instant cleanedAt
    ) {
    }

    @Transactional(readOnly = true)
    public RetentionSettingsDto getSettings() {
        AuditRetentionSettings settings = settingsRepository.findById(SINGLETON_ID)
                .orElseGet(AuditRetentionService::defaultSettings);
        return RetentionSettingsDto.from(settings);
    }

    @Transactional
    public RetentionSettingsDto updateSettings(
            UpdateRetentionRequest request,
            UUID actorId,
            String actorUsername,
            String actorRole,
            String ipAddress
    ) {
        if (request == null) {
            throw new IllegalArgumentException("Параметры автоочистки не переданы");
        }
        validateRetentionDays(request.retentionDays());

        AuditRetentionSettings settings = settingsRepository.findById(SINGLETON_ID)
                .orElseGet(AuditRetentionService::defaultSettings);

        String oldVal = String.format(
                Locale.ROOT,
                "auto=%s, days=%d",
                settings.isAutoCleanupEnabled(),
                settings.getRetentionDays()
        );

        settings.setId(SINGLETON_ID);
        settings.setAutoCleanupEnabled(request.autoCleanupEnabled());
        settings.setRetentionDays(request.retentionDays());
        settings.setUpdatedAt(Instant.now());
        AuditRetentionSettings saved = settingsRepository.save(settings);

        String newVal = String.format(
                Locale.ROOT,
                "auto=%s, days=%d",
                saved.isAutoCleanupEnabled(),
                saved.getRetentionDays()
        );

        auditService.logEvent(
                actorId,
                actorUsername,
                actorRole,
                "AUDIT_RETENTION_UPDATE",
                "AUDIT_RETENTION",
                oldVal,
                newVal,
                ipAddress
        );

        return RetentionSettingsDto.from(saved);
    }

    @Transactional
    public CleanupResultDto cleanupNow(
            CleanupRequest request,
            UUID actorId,
            String actorUsername,
            String actorRole,
            String ipAddress
    ) {
        String normalizedMode = normalizeMode(request != null ? request.mode() : null);
        AuditRetentionSettings settings = settingsRepository.findById(SINGLETON_ID)
                .orElseGet(AuditRetentionService::defaultSettings);

        Instant now = Instant.now();
        long deleted;
        Integer usedDays;
        String details;

        if (MODE_ALL.equals(normalizedMode)) {
            deleted = auditLogRepository.deleteAllLogs();
            usedDays = null;
            details = "Очистка всего журнала (удалено записей: " + deleted + ")";
        } else {
            int days = (request != null && request.olderThanDays() != null)
                    ? request.olderThanDays()
                    : settings.getRetentionDays();
            validateRetentionDays(days);
            Instant cutoff = now.minus(Duration.ofDays(days));
            deleted = auditLogRepository.deleteByTimestampBefore(cutoff);
            usedDays = days;
            details = "Удалены записи старше " + days + " дн. (удалено записей: " + deleted + ")";
        }

        settings.setId(SINGLETON_ID);
        settings.setLastCleanupAt(now);
        settings.setLastDeletedCount(deleted);
        settings.setUpdatedAt(now);
        settingsRepository.save(settings);

        auditService.logEvent(
                actorId,
                actorUsername,
                actorRole,
                "AUDIT_LOG_CLEANUP",
                "AUDIT_LOGS",
                null,
                details,
                ipAddress
        );

        return new CleanupResultDto(deleted, normalizedMode, usedDays, now);
    }

    @Scheduled(
            fixedDelayString = "${app.audit.cleanup-interval-ms:21600000}",
            initialDelayString = "${app.audit.cleanup-initial-delay-ms:120000}"
    )
    @Transactional
    public long runScheduledCleanup() {
        AuditRetentionSettings settings = settingsRepository.findById(SINGLETON_ID).orElse(null);
        if (settings == null || !settings.isAutoCleanupEnabled()) {
            return 0L;
        }

        int days = settings.getRetentionDays();
        if (days < MIN_RETENTION_DAYS || days > MAX_RETENTION_DAYS) {
            days = DEFAULT_RETENTION_DAYS;
        }

        Instant now = Instant.now();
        Instant cutoff = now.minus(Duration.ofDays(days));
        long deleted = auditLogRepository.deleteByTimestampBefore(cutoff);

        settings.setLastCleanupAt(now);
        settings.setLastDeletedCount(deleted);
        settings.setUpdatedAt(now);
        settingsRepository.save(settings);

        if (deleted > 0) {
            String details = "Автоматическая очистка записей старше " + days + " дн. (удалено записей: " + deleted + ")";
            auditService.logEvent(
                    null,
                    "SYSTEM",
                    "SYSTEM",
                    "AUDIT_LOG_CLEANUP",
                    "AUDIT_LOGS",
                    null,
                    details,
                    null
            );
            log.info("Scheduled audit log cleanup deleted {} entries older than {} days", deleted, days);
        }

        return deleted;
    }

    private static String normalizeMode(String rawMode) {
        if (rawMode == null || rawMode.isBlank()) {
            return MODE_OLDER_THAN_DAYS;
        }
        String upper = rawMode.trim().toUpperCase(Locale.ROOT);
        if (MODE_ALL.equals(upper) || MODE_OLDER_THAN_DAYS.equals(upper)) {
            return upper;
        }
        throw new IllegalArgumentException("Неизвестный режим очистки журнала: " + rawMode);
    }

    private static void validateRetentionDays(int days) {
        if (days < MIN_RETENTION_DAYS || days > MAX_RETENTION_DAYS) {
            throw new IllegalArgumentException("Срок хранения должен быть от 1 до 3650 дней");
        }
    }

    private static AuditRetentionSettings defaultSettings() {
        return AuditRetentionSettings.builder()
                .id(SINGLETON_ID)
                .autoCleanupEnabled(false)
                .retentionDays(DEFAULT_RETENTION_DAYS)
                .lastDeletedCount(0L)
                .updatedAt(Instant.now())
                .build();
    }
}
