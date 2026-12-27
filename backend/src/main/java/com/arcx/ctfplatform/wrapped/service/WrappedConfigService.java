package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigUpdateRequest;
import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Manages the single-row CTF Wrapped campaign configuration and student eligibility checks.
 */
@Service
@RequiredArgsConstructor
public class WrappedConfigService {

    public static final String SCOPE_ALL = "ALL";
    public static final String SCOPE_SCOPED = "SCOPED";
    public static final String DEFAULT_PERIOD_TITLE = "Осень 2026";
    public static final int MAX_PERIOD_TITLE_LENGTH = 120;
    public static final int MAX_TEACHER_NOTE_LENGTH = 500;

    private static final TypeReference<List<UUID>> UUID_LIST_TYPE = new TypeReference<>() {};

    private final JdbcClient db;
    private final ObjectMapper objectMapper;
    private final AuditService auditService;

    @Transactional(readOnly = true)
    public WrappedConfigDto getConfig() {
        return db.sql("""
                        SELECT enabled, period_title, period_from, period_to, visibility_scope,
                               target_flow_ids::text, target_group_ids::text,
                               include_casino, show_dashboard_banner, teacher_note, updated_at
                        FROM wrapped_config
                        WHERE id = 1
                        """)
                .query((rs, rowNum) -> mapRow(rs))
                .optional()
                .orElseGet(WrappedConfigService::defaultConfig);
    }

    @Transactional
    public WrappedConfigDto updateConfig(WrappedConfigUpdateRequest request, User actor) {
        if (request == null) {
            throw new IllegalArgumentException("Конфигурация Wrapped не может быть пустой");
        }

        Instant periodFrom = request.periodFrom();
        Instant periodTo = request.periodTo();
        if (periodFrom != null && periodTo != null && periodFrom.isAfter(periodTo)) {
            throw new IllegalArgumentException("Дата начала периода не может быть позже даты окончания");
        }

        String periodTitle = normalizePeriodTitle(request.periodTitle());
        String visibilityScope = normalizeVisibilityScope(request.visibilityScope());
        String teacherNote = normalizeTeacherNote(request.teacherNote());
        List<UUID> targetFlowIds = normalizeUuidList(request.targetFlowIds());
        List<UUID> targetGroupIds = normalizeUuidList(request.targetGroupIds());
        Instant updatedAt = Instant.now();
        UUID actorId = actor != null ? actor.getId() : null;

        db.sql("""
                INSERT INTO wrapped_config (
                    id, enabled, period_title, period_from, period_to, visibility_scope,
                    target_flow_ids, target_group_ids, include_casino, show_dashboard_banner,
                    teacher_note, updated_by, updated_at
                ) VALUES (
                    1, :enabled, :periodTitle, :periodFrom, :periodTo, :visibilityScope,
                    CAST(:targetFlowIds AS jsonb), CAST(:targetGroupIds AS jsonb), :includeCasino, :showDashboardBanner,
                    :teacherNote, CAST(:updatedBy AS uuid), :updatedAt
                )
                ON CONFLICT (id) DO UPDATE SET
                    enabled = EXCLUDED.enabled,
                    period_title = EXCLUDED.period_title,
                    period_from = EXCLUDED.period_from,
                    period_to = EXCLUDED.period_to,
                    visibility_scope = EXCLUDED.visibility_scope,
                    target_flow_ids = EXCLUDED.target_flow_ids,
                    target_group_ids = EXCLUDED.target_group_ids,
                    include_casino = EXCLUDED.include_casino,
                    show_dashboard_banner = EXCLUDED.show_dashboard_banner,
                    teacher_note = EXCLUDED.teacher_note,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = EXCLUDED.updated_at
                """)
                .param("enabled", request.enabled(), Types.BOOLEAN)
                .param("periodTitle", periodTitle, Types.VARCHAR)
                .param("periodFrom", toUtcOffsetDateTime(periodFrom), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("periodTo", toUtcOffsetDateTime(periodTo), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("visibilityScope", visibilityScope, Types.VARCHAR)
                .param("targetFlowIds", writeJson(targetFlowIds), Types.VARCHAR)
                .param("targetGroupIds", writeJson(targetGroupIds), Types.VARCHAR)
                .param("includeCasino", request.includeCasino(), Types.BOOLEAN)
                .param("showDashboardBanner", request.showDashboardBanner(), Types.BOOLEAN)
                .param("teacherNote", teacherNote, Types.VARCHAR)
                .param("updatedBy", actorId, Types.OTHER)
                .param("updatedAt", toUtcOffsetDateTime(updatedAt), Types.TIMESTAMP_WITH_TIMEZONE)
                .update();

        WrappedConfigDto saved = new WrappedConfigDto(
                request.enabled(),
                periodTitle,
                periodFrom,
                periodTo,
                visibilityScope,
                targetFlowIds,
                targetGroupIds,
                request.includeCasino(),
                request.showDashboardBanner(),
                teacherNote,
                updatedAt
        );

        auditService.logEvent(
                actorId,
                actor != null ? actor.getUsername() : "SYSTEM",
                actor != null && actor.getRole() != null ? actor.getRole().name() : null,
                "WRAPPED_CONFIG_UPDATE",
                "WRAPPED_CONFIG:1",
                null,
                writeJson(saved),
                null
        );

        return saved;
    }

    public boolean isStudentEligible(WrappedConfigDto config, Student student, Map<UUID, AcademicGroup> groupMap) {
        if (config == null || !config.enabled() || student == null || student.getStatus() != StudentStatus.ACTIVE) {
            return false;
        }
        if (SCOPE_ALL.equalsIgnoreCase(config.visibilityScope())) {
            return true;
        }
        if (!SCOPE_SCOPED.equalsIgnoreCase(config.visibilityScope())) {
            return false;
        }

        UUID groupId = student.getGroupId();
        if (groupId == null) {
            return false;
        }
        if (config.targetGroupIds() != null && config.targetGroupIds().contains(groupId)) {
            return true;
        }

        AcademicGroup group = groupMap != null ? groupMap.get(groupId) : null;
        if (group == null && student.getAcademicGroup() != null && Hibernate.isInitialized(student.getAcademicGroup())) {
            group = student.getAcademicGroup();
        }
        UUID flowId = group != null ? group.getStreamId() : null;
        return flowId != null && config.targetFlowIds() != null && config.targetFlowIds().contains(flowId);
    }

    private WrappedConfigDto mapRow(ResultSet rs) throws SQLException {
        return new WrappedConfigDto(
                rs.getBoolean("enabled"),
                rs.getString("period_title"),
                toInstant(rs.getTimestamp("period_from")),
                toInstant(rs.getTimestamp("period_to")),
                rs.getString("visibility_scope"),
                readUuidList(rs.getString("target_flow_ids")),
                readUuidList(rs.getString("target_group_ids")),
                rs.getBoolean("include_casino"),
                rs.getBoolean("show_dashboard_banner"),
                rs.getString("teacher_note"),
                toInstant(rs.getTimestamp("updated_at"))
        );
    }

    private static WrappedConfigDto defaultConfig() {
        return new WrappedConfigDto(
                false,
                DEFAULT_PERIOD_TITLE,
                null,
                null,
                SCOPE_ALL,
                List.of(),
                List.of(),
                true,
                true,
                null,
                null
        );
    }

    private static String normalizePeriodTitle(String periodTitle) {
        if (periodTitle == null || periodTitle.isBlank()) {
            return DEFAULT_PERIOD_TITLE;
        }
        String trimmed = periodTitle.trim();
        if (trimmed.length() > MAX_PERIOD_TITLE_LENGTH) {
            throw new IllegalArgumentException("Название периода не должно превышать " + MAX_PERIOD_TITLE_LENGTH + " символов");
        }
        return trimmed;
    }

    private static String normalizeVisibilityScope(String visibilityScope) {
        if (visibilityScope == null || visibilityScope.isBlank()) {
            throw new IllegalArgumentException("Область видимости Wrapped обязательна");
        }
        String normalized = visibilityScope.trim().toUpperCase(Locale.ROOT);
        if (!SCOPE_ALL.equals(normalized) && !SCOPE_SCOPED.equals(normalized)) {
            throw new IllegalArgumentException("Недопустимая область видимости Wrapped: " + visibilityScope);
        }
        return normalized;
    }

    private static String normalizeTeacherNote(String teacherNote) {
        if (teacherNote == null) {
            return null;
        }
        String trimmed = teacherNote.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > MAX_TEACHER_NOTE_LENGTH) {
            throw new IllegalArgumentException("Комментарий преподавателя не должен превышать " + MAX_TEACHER_NOTE_LENGTH + " символов");
        }
        return trimmed;
    }

    private static List<UUID> normalizeUuidList(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return ids.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    private List<UUID> readUuidList(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<UUID> parsed = objectMapper.readValue(json, UUID_LIST_TYPE);
            return normalizeUuidList(parsed);
        } catch (JacksonException e) {
            throw new IllegalStateException("Ошибка чтения списка UUID из конфигурации Wrapped", e);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException e) {
            throw new IllegalStateException("Ошибка сериализации конфигурации Wrapped", e);
        }
    }

    private static OffsetDateTime toUtcOffsetDateTime(Instant instant) {
        return instant != null ? instant.atOffset(ZoneOffset.UTC) : null;
    }

    private static Instant toInstant(Timestamp timestamp) {
        return timestamp != null ? timestamp.toInstant() : null;
    }
}
