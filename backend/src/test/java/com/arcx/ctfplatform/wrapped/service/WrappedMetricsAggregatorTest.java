package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.service.WrappedMetricsAggregator.RankResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;

@ExtendWith(MockitoExtension.class)
class WrappedMetricsAggregatorTest {

    @Mock
    private JdbcClient jdbcClient;

    private WrappedMetricsAggregator aggregator;

    private final Map<String, List<Map<String, Object>>> tableRows = new HashMap<>();
    private final List<CapturedQuery> capturedQueries = new ArrayList<>();

    private record CapturedQuery(String sql, Map<String, Object> params, Map<String, Integer> paramTypes) {}

    @BeforeEach
    void setUp() {
        aggregator = new WrappedMetricsAggregator(jdbcClient, "Europe/Moscow");
        tableRows.clear();
        capturedQueries.clear();

        lenient().when(jdbcClient.sql(anyString())).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            Map<String, Object> params = new HashMap<>();
            Map<String, Integer> paramTypes = new HashMap<>();
            capturedQueries.add(new CapturedQuery(sql, params, paramTypes));

            JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
            lenient().when(spec.param(anyString(), any())).thenAnswer(inv -> {
                params.put(inv.getArgument(0), inv.getArgument(1));
                return spec;
            });
            lenient().when(spec.param(anyString(), any(), anyInt())).thenAnswer(inv -> {
                params.put(inv.getArgument(0), inv.getArgument(1));
                paramTypes.put(inv.getArgument(0), inv.getArgument(2));
                return spec;
            });
            lenient().when(spec.query(any(RowMapper.class))).thenAnswer(inv -> {
                @SuppressWarnings("unchecked")
                RowMapper<Object> mapper = inv.getArgument(0);
                List<Map<String, Object>> rows = rowsForSql(sql, params);
                List<Object> mapped = new ArrayList<>(rows.size());
                for (int i = 0; i < rows.size(); i++) {
                    mapped.add(mapper.mapRow(mockResultSet(rows.get(i)), i));
                }
                @SuppressWarnings("unchecked")
                JdbcClient.MappedQuerySpec<Object> mappedSpec = mock(JdbcClient.MappedQuerySpec.class);
                lenient().when(mappedSpec.list()).thenReturn(mapped);
                return mappedSpec;
            });
            return spec;
        });
    }

    @Test
    void ctfStats_ignoresDraftAndTestModeCompetitions_handlesFirstBloodTies_sniper_fastestIn1sTo7d_andStubborn() {
        UUID studentA = UUID.randomUUID();
        UUID studentB = UUID.randomUUID();
        UUID compActive = UUID.randomUUID();
        UUID taskFast = UUID.randomUUID();
        UUID taskTie = UUID.randomUUID();
        UUID taskStubborn = UUID.randomUUID();
        UUID taskTooFast = UUID.randomUUID();
        UUID taskTooSlow = UUID.randomUUID();

        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        Instant base = Instant.parse("2026-10-10T10:00:00Z");

        tableRows.put("attempts", List.of(
                // taskFast: sniper solve by A in 120s (opened at base, solved at base+120s)
                attemptRow(studentA, compActive, taskFast, true, base.plusSeconds(120), "SQLi 101", "Web"),
                // taskTie: exact timestamp tie for First Blood between A and B (2 attempts for A -> not sniper)
                attemptRow(studentA, compActive, taskTie, false, base.plusSeconds(200), "RSA Baby", "Crypto"),
                attemptRow(studentA, compActive, taskTie, true, base.plusSeconds(300), "RSA Baby", "Crypto"),
                attemptRow(studentB, compActive, taskTie, true, base.plusSeconds(300), "RSA Baby", "Crypto"),
                // taskStubborn: 4 attempts until first correct (mostStubbornSolve = 4), blank category -> "Другое"
                attemptRow(studentA, compActive, taskStubborn, false, base.plusSeconds(10), "Kernel Escape", "  "),
                attemptRow(studentA, compActive, taskStubborn, false, base.plusSeconds(20), "Kernel Escape", "  "),
                attemptRow(studentA, compActive, taskStubborn, false, base.plusSeconds(30), "Kernel Escape", "  "),
                attemptRow(studentA, compActive, taskStubborn, true, base.plusSeconds(40), "Kernel Escape", "  "),
                // taskTooFast: 500ms (< 1s) -> excluded from fastestSolve
                attemptRow(studentA, compActive, taskTooFast, true, base.plusMillis(500), "Instant Flag", "Web"),
                // taskTooSlow: 8 days (> 7d) -> excluded from fastestSolve
                attemptRow(studentA, compActive, taskTooSlow, true, base.plusSeconds(8L * 86400), "Long Flag", "Rev")
        ));

        // Global first correct timestamps (tie on taskTie, B beat A on taskFast by 10s)
        tableRows.put("first_bloods", List.of(
                firstBloodRow(compActive, taskFast, base.plusSeconds(110)),
                firstBloodRow(compActive, taskTie, base.plusSeconds(300)),
                firstBloodRow(compActive, taskStubborn, base.plusSeconds(40)),
                firstBloodRow(compActive, taskTooFast, base.plusMillis(500)),
                firstBloodRow(compActive, taskTooSlow, base.plusSeconds(8L * 86400))
        ));

        tableRows.put("student_task_opens", List.of(
                openRow(studentA, taskFast, base),
                openRow(studentA, taskTooFast, base),
                openRow(studentA, taskTooSlow, base)
        ));

        Map<UUID, CtfStatsDto> statsByStudent = aggregator.aggregateCtfForStudents(List.of(studentA, studentB), from, to);
        CtfStatsDto statsA = statsByStudent.get(studentA);

        assertThat(statsA.uniqueSolvedCount()).isEqualTo(5);
        assertThat(statsA.totalAttempts()).isEqualTo(9);
        assertThat(statsA.correctAttempts()).isEqualTo(5);
        assertThat(statsA.wrongAttempts()).isEqualTo(4);
        assertThat(statsA.accuracyPercent()).isCloseTo(55.6, within(0.05));
        // Snipers: taskFast, taskTooFast, taskTooSlow (3 solved with 0 wrong before first correct)
        assertThat(statsA.sniperSolvesCount()).isEqualTo(3);
        // First bloods: taskTie (tie with B), taskStubborn, taskTooFast, taskTooSlow (4 total; missed taskFast)
        assertThat(statsA.firstBloodsCount()).isEqualTo(4);
        assertThat(statsA.fastestSolve()).isNotNull();
        assertThat(statsA.fastestSolve().taskTitle()).isEqualTo("SQLi 101");
        assertThat(statsA.fastestSolve().durationSeconds()).isEqualTo(120L);
        assertThat(statsA.mostStubbornSolve()).isNotNull();
        assertThat(statsA.mostStubbornSolve().taskTitle()).isEqualTo("Kernel Escape");
        assertThat(statsA.mostStubbornSolve().attemptsCount()).isEqualTo(4);
        assertThat(statsA.topCategory()).isEqualTo("Web");
        assertThat(statsA.categories()).extracting("category").containsExactly("Web", "Crypto", "Rev", "Другое");
        assertThat(statsA.activityTimestamps()).hasSize(9);

        // Verify studentB also gets First Blood on taskTie (tie counts for both)
        CtfStatsDto statsB = statsByStudent.get(studentB);
        assertThat(statsB.firstBloodsCount()).isEqualTo(1);

        // Verify SQL filters out DRAFT and test_mode competitions and binds TIMESTAMPTZ in UTC
        CapturedQuery attemptsQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("JOIN competitions c"))
                .findFirst()
                .orElseThrow();
        assertThat(attemptsQuery.sql()).contains("c.status <> 'DRAFT'");
        assertThat(attemptsQuery.sql()).contains("c.test_mode = FALSE");
        assertThat(attemptsQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(attemptsQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);

        // Global First Blood query must NOT apply [from, to] predicates
        CapturedQuery firstBloodQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("MIN(a.submitted_at)"))
                .findFirst()
                .orElseThrow();
        assertThat(firstBloodQuery.sql()).doesNotContain("submitted_at >=").doesNotContain("submitted_at <=");
        assertThat(firstBloodQuery.params()).doesNotContainKeys("from", "to");
    }

    @Test
    void rhythm_computesPeakHourPeakDayNightPercentActiveDaysAndLongestStreakInConfiguredZone() {
        ZoneId moscow = ZoneId.of("Europe/Moscow"); // UTC+3
        // Monday 2026-10-05 23:30 MSK (= 20:30 UTC) -> night, hour 23, Mon
        // Tuesday 2026-10-06 00:30 MSK (= 2026-10-05 21:30 UTC) -> night, hour 0, Tue
        // Tuesday 2026-10-06 14:00 MSK (= 11:00 UTC) -> day, hour 14, Tue
        // Wednesday 2026-10-07 23:00 MSK (= 20:00 UTC) -> night, hour 23, Wed
        // Friday 2026-10-09 23:15 MSK (= 20:15 UTC) -> night, hour 23, Fri
        List<Instant> timestamps = List.of(
                Instant.parse("2026-10-05T20:30:00Z"),
                Instant.parse("2026-10-05T21:30:00Z"),
                Instant.parse("2026-10-06T11:00:00Z"),
                Instant.parse("2026-10-07T20:00:00Z"),
                Instant.parse("2026-10-09T20:15:00Z")
        );

        RhythmDto rhythm = aggregator.aggregateRhythm(timestamps, moscow);

        assertThat(rhythm.totalEventsCount()).isEqualTo(5);
        assertThat(rhythm.hourlyActivity()).hasSize(24);
        assertThat(rhythm.hourlyActivity()[23]).isEqualTo(3);
        assertThat(rhythm.hourlyActivity()[0]).isEqualTo(1);
        assertThat(rhythm.hourlyActivity()[14]).isEqualTo(1);
        assertThat(rhythm.peakHour()).isEqualTo(23);
        assertThat(rhythm.peakDayOfWeek()).isEqualTo(2); // Tuesday has 2 events
        assertThat(rhythm.peakDayName()).isEqualTo("Вторник");
        assertThat(rhythm.nightActivityPercent()).isCloseTo(80.0, within(0.05));
        assertThat(rhythm.activeDaysCount()).isEqualTo(4); // Oct 5, 6, 7, 9
        assertThat(rhythm.longestStreakDays()).isEqualTo(3); // Oct 5 -> 6 -> 7
    }

    @Test
    void computeRank_usesStandardCompetitionRanking113AndHandlesSingleStudentGroup() {
        List<Double> scores = List.of(90.0, 90.0, 70.0, 50.0);

        RankResult first = WrappedMetricsAggregator.computeRank(90.0, scores);
        RankResult third = WrappedMetricsAggregator.computeRank(70.0, scores);
        RankResult fourth = WrappedMetricsAggregator.computeRank(50.0, scores);
        RankResult single = WrappedMetricsAggregator.computeRank(42.0, List.of(42.0));

        assertThat(first).isEqualTo(new RankResult(1, 4, 25.0));
        assertThat(third).isEqualTo(new RankResult(3, 4, 75.0));
        assertThat(fourth).isEqualTo(new RankResult(4, 4, 100.0));
        assertThat(single).isEqualTo(new RankResult(1, 1, 100.0));
    }

    @Test
    void emptyActivity_producesZeroesAndNullsWithNoNaN() {
        UUID studentId = UUID.randomUUID();
        RhythmDto rhythm = aggregator.aggregateRhythm(List.of(), ZoneId.of("UTC"));
        assertThat(rhythm.hourlyActivity()).hasSize(24).containsOnly(0);
        assertThat(rhythm.peakHour()).isNull();
        assertThat(rhythm.peakDayOfWeek()).isNull();
        assertThat(rhythm.peakDayName()).isNull();
        assertThat(rhythm.nightActivityPercent()).isZero().isNotNaN();
        assertThat(rhythm.activeDaysCount()).isZero();
        assertThat(rhythm.longestStreakDays()).isZero();
        assertThat(rhythm.totalEventsCount()).isZero();

        CtfStatsDto ctf = aggregator.aggregateCtfForStudents(List.of(studentId), null, null).get(studentId);
        assertThat(ctf.uniqueSolvedCount()).isZero();
        assertThat(ctf.totalAttempts()).isZero();
        assertThat(ctf.accuracyPercent()).isZero().isNotNaN();
        assertThat(ctf.fastestSolve()).isNull();
        assertThat(ctf.mostStubbornSolve()).isNull();
        assertThat(ctf.topCategory()).isNull();
        assertThat(ctf.categories()).isEmpty();

        SocialStatsDto social = aggregator.aggregateSocialForStudents(List.of(studentId), null, null).get(studentId);
        assertThat(social).isEqualTo(new SocialStatsDto(0, 0, 0));

        RankResult emptyRank = WrappedMetricsAggregator.computeRank(0.0, List.of());
        assertThat(emptyRank.percentile()).isNotNaN().isEqualTo(100.0);
        assertThat(emptyRank.total()).isZero();
    }

    @Test
    void socialStats_countsStudentMessagesAiQuestionsAndPromoClaimsWithUtcBounds() {
        UUID studentId = UUID.randomUUID();
        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");

        tableRows.put("chat_messages", List.of(Map.of("student_id", studentId, "cnt", 7)));
        tableRows.put("ai_chat_messages", List.of(Map.of("student_id", studentId, "cnt", 12)));
        tableRows.put("promo_code_claims", List.of(Map.of("student_id", studentId, "cnt", 3)));

        SocialStatsDto social = aggregator.aggregateSocialForStudents(List.of(studentId), from, to).get(studentId);
        assertThat(social).isEqualTo(new SocialStatsDto(7, 12, 3));

        CapturedQuery chatQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("FROM chat_messages"))
                .findFirst()
                .orElseThrow();
        assertThat(chatQuery.sql()).contains("m.from_teacher = FALSE");
        assertThat(chatQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(chatQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);

        CapturedQuery aiQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("FROM ai_chat_messages"))
                .findFirst()
                .orElseThrow();
        assertThat(aiQuery.sql()).contains("m.role = 'USER'");
        assertThat(aiQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(aiQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
    }

    private List<Map<String, Object>> rowsForSql(String sql, Map<String, Object> params) {
        if (sql.contains("MIN(a.submitted_at)")) {
            return tableRows.getOrDefault("first_bloods", List.of());
        }
        if (sql.contains("FROM attempts a")) {
            @SuppressWarnings("unchecked")
            Collection<UUID> ids = (Collection<UUID>) params.get("studentIds");
            return tableRows.getOrDefault("attempts", List.of()).stream()
                    .filter(r -> ids.contains(r.get("student_id")))
                    .toList();
        }
        if (sql.contains("FROM student_task_opens")) {
            @SuppressWarnings("unchecked")
            Collection<UUID> ids = (Collection<UUID>) params.get("studentIds");
            return tableRows.getOrDefault("student_task_opens", List.of()).stream()
                    .filter(r -> ids.contains(r.get("student_id")))
                    .toList();
        }
        if (sql.contains("FROM chat_messages")) {
            return tableRows.getOrDefault("chat_messages", List.of());
        }
        if (sql.contains("FROM ai_chat_messages")) {
            return tableRows.getOrDefault("ai_chat_messages", List.of());
        }
        if (sql.contains("FROM promo_code_claims")) {
            return tableRows.getOrDefault("promo_code_claims", List.of());
        }
        return List.of();
    }

    private ResultSet mockResultSet(Map<String, Object> row) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        lenient().when(rs.getObject(anyString())).thenAnswer(inv -> row.get(inv.getArgument(0)));
        lenient().when(rs.getObject(anyString(), any(Class.class))).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            Class<?> type = inv.getArgument(1);
            if (val == null) return null;
            if (type.isInstance(val)) return val;
            if (type == UUID.class && val instanceof String s) return UUID.fromString(s);
            return val;
        });
        lenient().when(rs.getString(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            return val == null ? null : val.toString();
        });
        lenient().when(rs.getBoolean(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            return Boolean.TRUE.equals(val);
        });
        lenient().when(rs.getInt(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            return val == null ? 0 : ((Number) val).intValue();
        });
        lenient().when(rs.getTimestamp(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            if (val == null) return null;
            if (val instanceof Timestamp ts) return ts;
            if (val instanceof Instant i) return Timestamp.from(i);
            return null;
        });
        return rs;
    }

    private static Map<String, Object> attemptRow(UUID studentId, UUID compId, UUID taskId, boolean isCorrect, Instant at, String title, String category) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("competition_id", compId);
        row.put("task_id", taskId);
        row.put("is_correct", isCorrect);
        row.put("submitted_at", Timestamp.from(at));
        row.put("task_title", title);
        row.put("task_category", category);
        return row;
    }

    private static Map<String, Object> firstBloodRow(UUID compId, UUID taskId, Instant firstCorrectAt) {
        Map<String, Object> row = new HashMap<>();
        row.put("competition_id", compId);
        row.put("task_id", taskId);
        row.put("first_correct_at", Timestamp.from(firstCorrectAt));
        return row;
    }

    private static Map<String, Object> openRow(UUID studentId, UUID taskId, Instant openedAt) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("task_id", taskId);
        row.put("first_opened_at", Timestamp.from(openedAt));
        return row;
    }
}
