package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigUpdateRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WrappedConfigServiceTest {

    @Mock
    private JdbcClient jdbcClient;

    @Mock
    private AuditService auditService;

    private ObjectMapper objectMapper;
    private WrappedConfigService service;

    @BeforeEach
    void setUp() {
        objectMapper = JsonMapper.builder().findAndAddModules().build();
        service = new WrappedConfigService(jdbcClient, objectMapper, auditService);
    }

    @Test
    void updateConfig_rejectsPeriodFromAfterPeriodTo() {
        Instant from = Instant.parse("2026-12-20T00:00:00Z");
        Instant to = Instant.parse("2026-12-01T00:00:00Z");
        WrappedConfigUpdateRequest request = new WrappedConfigUpdateRequest(
                true,
                "Осень 2026",
                from,
                to,
                "ALL",
                List.of(),
                List.of(),
                true,
                true,
                "Note"
        );
        User actor = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();

        assertThatThrownBy(() -> service.updateConfig(request, actor))
                .isInstanceOf(IllegalArgumentException.class);
        verify(auditService, never()).logEvent(any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void updateConfig_rejectsInvalidVisibilityScopeAndOverlongTeacherNote() {
        User actor = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();

        WrappedConfigUpdateRequest invalidScope = new WrappedConfigUpdateRequest(
                true,
                "Осень 2026",
                null,
                null,
                "GROUP_ONLY",
                List.of(),
                List.of(),
                true,
                true,
                "Valid note"
        );
        assertThatThrownBy(() -> service.updateConfig(invalidScope, actor))
                .isInstanceOf(IllegalArgumentException.class);

        WrappedConfigUpdateRequest overlongNote = new WrappedConfigUpdateRequest(
                true,
                "Осень 2026",
                null,
                null,
                "ALL",
                List.of(),
                List.of(),
                true,
                true,
                "x".repeat(501)
        );
        assertThatThrownBy(() -> service.updateConfig(overlongNote, actor))
                .isInstanceOf(IllegalArgumentException.class);

        verify(auditService, never()).logEvent(any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void updateConfig_savesNormalizedConfigAndLogsAuditEvent() {
        JdbcClient.StatementSpec statementSpec = mock(JdbcClient.StatementSpec.class);
        when(jdbcClient.sql(anyString())).thenReturn(statementSpec);
        when(statementSpec.param(anyString(), any(), anyInt())).thenReturn(statementSpec);
        when(statementSpec.update()).thenReturn(1);

        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        User actor = User.builder().id(actorId).username("teacher1").role(Role.INSTRUCTOR).build();

        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        WrappedConfigUpdateRequest request = new WrappedConfigUpdateRequest(
                true,
                "  Зима 2026  ",
                from,
                to,
                " scoped ",
                Arrays.asList(flowId, null, flowId),
                Arrays.asList(null, groupId, groupId),
                false,
                true,
                "  Молодцы!  "
        );

        WrappedConfigDto saved = service.updateConfig(request, actor);

        assertThat(saved.enabled()).isTrue();
        assertThat(saved.periodTitle()).isEqualTo("Зима 2026");
        assertThat(saved.periodFrom()).isEqualTo(from);
        assertThat(saved.periodTo()).isEqualTo(to);
        assertThat(saved.visibilityScope()).isEqualTo("SCOPED");
        assertThat(saved.targetFlowIds()).containsExactly(flowId);
        assertThat(saved.targetGroupIds()).containsExactly(groupId);
        assertThat(saved.includeCasino()).isFalse();
        assertThat(saved.showDashboardBanner()).isTrue();
        assertThat(saved.teacherNote()).isEqualTo("Молодцы!");
        assertThat(saved.updatedAt()).isNotNull();

        verify(statementSpec).param("periodFrom", from.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
        verify(statementSpec).param("periodTo", to.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
        ArgumentCaptor<OffsetDateTime> updatedAtCaptor = ArgumentCaptor.forClass(OffsetDateTime.class);
        verify(statementSpec).param(eq("updatedAt"), updatedAtCaptor.capture(), eq(Types.TIMESTAMP_WITH_TIMEZONE));
        assertThat(updatedAtCaptor.getValue().getOffset()).isEqualTo(ZoneOffset.UTC);
        assertThat(updatedAtCaptor.getValue().toInstant()).isEqualTo(saved.updatedAt());

        verify(statementSpec).update();
        verify(auditService).logEvent(
                eq(actorId),
                eq("teacher1"),
                eq("INSTRUCTOR"),
                eq("WRAPPED_CONFIG_UPDATE"),
                anyString(),
                any(),
                anyString(),
                any()
        );
    }

    @Test
    void updateConfig_bindsNullPeriodBoundsWithTimestampWithTimezone() {
        JdbcClient.StatementSpec statementSpec = mock(JdbcClient.StatementSpec.class);
        when(jdbcClient.sql(anyString())).thenReturn(statementSpec);
        when(statementSpec.param(anyString(), any(), anyInt())).thenReturn(statementSpec);
        when(statementSpec.update()).thenReturn(1);

        User actor = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();
        WrappedConfigUpdateRequest request = new WrappedConfigUpdateRequest(
                false,
                "Осень 2026",
                null,
                null,
                "ALL",
                List.of(),
                List.of(),
                true,
                true,
                null
        );

        WrappedConfigDto saved = service.updateConfig(request, actor);

        assertThat(saved.periodFrom()).isNull();
        assertThat(saved.periodTo()).isNull();
        verify(statementSpec).param("periodFrom", null, Types.TIMESTAMP_WITH_TIMEZONE);
        verify(statementSpec).param("periodTo", null, Types.TIMESTAMP_WITH_TIMEZONE);
        verify(statementSpec).param(eq("updatedAt"), any(OffsetDateTime.class), eq(Types.TIMESTAMP_WITH_TIMEZONE));
    }

    @Test
    void isStudentEligible_respectsEnabledAllAndScopedFlowAndGroup() {
        UUID flowId1 = UUID.randomUUID();
        UUID flowId2 = UUID.randomUUID();
        UUID groupId1 = UUID.randomUUID();
        UUID groupId2 = UUID.randomUUID();
        UUID groupId3 = UUID.randomUUID();

        AcademicFlow flow1 = AcademicFlow.builder().id(flowId1).name("Поток 1").academicYear("2026").build();
        AcademicFlow flow2 = AcademicFlow.builder().id(flowId2).name("Поток 2").academicYear("2026").build();
        AcademicGroup group1 = AcademicGroup.builder().id(groupId1).name("G1").academicFlow(flow1).build();
        AcademicGroup group2 = AcademicGroup.builder().id(groupId2).name("G2").academicFlow(flow2).build();
        AcademicGroup group3 = AcademicGroup.builder().id(groupId3).name("G3").academicFlow(flow2).build();

        Map<UUID, AcademicGroup> groupMap = Map.of(
                groupId1, group1,
                groupId2, group2,
                groupId3, group3
        );

        Student activeGroup1 = Student.builder()
                .id(UUID.randomUUID())
                .status(StudentStatus.ACTIVE)
                .academicGroup(AcademicGroup.builder().id(groupId1).build())
                .build();
        Student activeGroup2 = Student.builder()
                .id(UUID.randomUUID())
                .status(StudentStatus.ACTIVE)
                .academicGroup(AcademicGroup.builder().id(groupId2).build())
                .build();
        Student activeGroup3 = Student.builder()
                .id(UUID.randomUUID())
                .status(StudentStatus.ACTIVE)
                .academicGroup(AcademicGroup.builder().id(groupId3).build())
                .build();
        Student blockedGroup1 = Student.builder()
                .id(UUID.randomUUID())
                .status(StudentStatus.BLOCKED)
                .academicGroup(AcademicGroup.builder().id(groupId1).build())
                .build();
        Student activeNoGroup = Student.builder()
                .id(UUID.randomUUID())
                .status(StudentStatus.ACTIVE)
                .build();

        WrappedConfigDto disabled = new WrappedConfigDto(
                false, "Осень 2026", null, null, "ALL", List.of(), List.of(), true, true, null, Instant.now()
        );
        assertThat(service.isStudentEligible(disabled, activeGroup1, groupMap)).isFalse();

        WrappedConfigDto allEnabled = new WrappedConfigDto(
                true, "Осень 2026", null, null, "ALL", List.of(), List.of(), true, true, null, Instant.now()
        );
        assertThat(service.isStudentEligible(allEnabled, null, groupMap)).isFalse();
        assertThat(service.isStudentEligible(allEnabled, blockedGroup1, groupMap)).isFalse();
        assertThat(service.isStudentEligible(allEnabled, activeGroup1, groupMap)).isTrue();
        assertThat(service.isStudentEligible(allEnabled, activeNoGroup, groupMap)).isTrue();

        WrappedConfigDto scoped = new WrappedConfigDto(
                true, "Осень 2026", null, null, "SCOPED", List.of(flowId1), List.of(groupId2), true, true, null, Instant.now()
        );
        assertThat(service.isStudentEligible(scoped, activeGroup1, groupMap)).isTrue();
        assertThat(service.isStudentEligible(scoped, activeGroup2, groupMap)).isTrue();
        assertThat(service.isStudentEligible(scoped, activeGroup3, groupMap)).isFalse();
        assertThat(service.isStudentEligible(scoped, blockedGroup1, groupMap)).isFalse();
        assertThat(service.isStudentEligible(scoped, activeNoGroup, groupMap)).isFalse();
    }

    @Test
    @SuppressWarnings("unchecked")
    void getConfig_mapsRowFromDatabase() throws Exception {
        JdbcClient.StatementSpec statementSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<WrappedConfigDto> mappedQuerySpec = mock(JdbcClient.MappedQuerySpec.class);
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T00:00:00Z");
        Instant updatedAt = Instant.parse("2026-12-27T12:00:00Z");

        ResultSet rs = mock(ResultSet.class);
        when(rs.getBoolean("enabled")).thenReturn(true);
        when(rs.getString("period_title")).thenReturn("Осень 2026");
        when(rs.getTimestamp("period_from")).thenReturn(Timestamp.from(from));
        when(rs.getTimestamp("period_to")).thenReturn(Timestamp.from(to));
        when(rs.getString("visibility_scope")).thenReturn("SCOPED");
        when(rs.getString("target_flow_ids")).thenReturn("[\"" + flowId + "\"]");
        when(rs.getString("target_group_ids")).thenReturn("[\"" + groupId + "\"]");
        when(rs.getBoolean("include_casino")).thenReturn(false);
        when(rs.getBoolean("show_dashboard_banner")).thenReturn(true);
        when(rs.getString("teacher_note")).thenReturn("Итоги семестра");
        when(rs.getTimestamp("updated_at")).thenReturn(Timestamp.from(updatedAt));

        when(jdbcClient.sql(anyString())).thenReturn(statementSpec);
        when(statementSpec.query(any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<WrappedConfigDto> mapper = inv.getArgument(0);
            WrappedConfigDto mapped = mapper.mapRow(rs, 0);
            when(mappedQuerySpec.optional()).thenReturn(Optional.of(mapped));
            return mappedQuerySpec;
        });

        WrappedConfigDto config = service.getConfig();

        assertThat(config.enabled()).isTrue();
        assertThat(config.periodTitle()).isEqualTo("Осень 2026");
        assertThat(config.periodFrom()).isEqualTo(from);
        assertThat(config.periodTo()).isEqualTo(to);
        assertThat(config.visibilityScope()).isEqualTo("SCOPED");
        assertThat(config.targetFlowIds()).containsExactly(flowId);
        assertThat(config.targetGroupIds()).containsExactly(groupId);
        assertThat(config.includeCasino()).isFalse();
        assertThat(config.showDashboardBanner()).isTrue();
        assertThat(config.teacherNote()).isEqualTo("Итоги семестра");
        assertThat(config.updatedAt()).isEqualTo(updatedAt);
    }
}
