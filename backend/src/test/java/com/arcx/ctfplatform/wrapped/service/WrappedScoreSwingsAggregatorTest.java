package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.PromoChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.TeacherChangesDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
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
class WrappedScoreSwingsAggregatorTest {

    @Mock
    private JdbcClient jdbcClient;

    private WrappedScoreSwingsAggregator aggregator;

    private final Map<String, List<Map<String, Object>>> tableRows = new HashMap<>();
    private final List<CapturedQuery> capturedQueries = new ArrayList<>();

    private record CapturedQuery(String sql, Map<String, Object> params, Map<String, Integer> paramTypes) {}

    @BeforeEach
    void setUp() {
        ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();
        aggregator = new WrappedScoreSwingsAggregator(jdbcClient, objectMapper);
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
    void excludesSystemScoreAdjustmentsCaseInsensitivelyAndNullAuthors() {
        UUID studentId = UUID.randomUUID();
        UUID teacherId = UUID.randomUUID();
        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        Instant t1 = Instant.parse("2026-10-10T12:00:00Z");

        tableRows.put("score_adjustments", List.of(
                scoreAdjRow(studentId, 15, "CTF-drop · Case", teacherId, t1),
                scoreAdjRow(studentId, -10, "Обмен фишек в покере", teacherId, t1),
                scoreAdjRow(studentId, 5, "Промокод FALL26", teacherId, t1),
                scoreAdjRow(studentId, 7, "Колесо «Додеп»", teacherId, t1),
                scoreAdjRow(studentId, -3, "лотерея выигрыш", teacherId, t1),
                scoreAdjRow(studentId, 12, "ctf-дроп приз", teacherId, t1),
                scoreAdjRow(studentId, 20, "Штраф по промокоду X", teacherId, t1),
                scoreAdjRow(studentId, 4, "Ручная правка без автора", null, t1),
                scoreAdjRow(studentId, 8, "Бонус за защиту", teacherId, t1),
                scoreAdjRow(studentId, -2, "Штраф за опоздание", teacherId, t1.plusSeconds(60))
        ));

        ScoreSwingsDto result = aggregator.aggregateForStudent(studentId, from, to, 0);
        TeacherChangesDto tc = result.teacherChanges();

        assertThat(tc.totalChanges()).isEqualTo(2);
        assertThat(tc.positiveCount()).isEqualTo(1);
        assertThat(tc.negativeCount()).isEqualTo(1);
        assertThat(tc.ctfNetDelta()).isCloseTo(6.0, within(1e-6));
        assertThat(tc.biggestBonus()).isNotNull();
        assertThat(tc.biggestBonus().delta()).isCloseTo(8.0, within(1e-6));
        assertThat(tc.biggestBonus().unit()).isEqualTo("CTF");
        assertThat(tc.biggestBonus().reason()).isEqualTo("Бонус за защиту");
        assertThat(tc.biggestPenalty()).isNotNull();
        assertThat(tc.biggestPenalty().delta()).isCloseTo(-2.0, within(1e-6));
        assertThat(tc.biggestPenalty().reason()).isEqualTo("Штраф за опоздание");

        // Verify TIMESTAMPTZ parameters are bound as UTC OffsetDateTime with TIMESTAMP_WITH_TIMEZONE
        CapturedQuery adjQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("score_adjustments"))
                .findFirst()
                .orElseThrow();
        assertThat(adjQuery.sql()).contains("created_by_user_id IS NOT NULL");
        assertThat(adjQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(adjQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        assertThat(adjQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(adjQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
    }

    @Test
    void separatesStudentLabHistoryFromSystemSourcesAndFallsBackToLabScoreHistoryWhenNoNonSystemRows() {
        UUID studentWithModernHistory = UUID.randomUUID();
        UUID studentWithSystemOnlyModern = UUID.randomUUID();
        UUID studentWithLegacyOnly = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-05T10:00:00Z");
        Instant t2 = Instant.parse("2026-10-06T11:00:00Z");
        Instant t3 = Instant.parse("2026-10-07T12:00:00Z");

        tableRows.put("student_lab_history", List.of(
                // Modern student: 1 manual bonus, 1 manual zero-delta accept toggle, 1 each of system sources
                labHistoryRow(studentWithModernHistory, 1, "DEFENSE", BigDecimal.valueOf(5.0), "Защита ЛР 1", t1),
                labHistoryRow(studentWithModernHistory, 2, "GRADEBOOK", BigDecimal.ZERO, "Зачтена", t2),
                labHistoryRow(studentWithModernHistory, 3, "LOTTERY", BigDecimal.valueOf(3.0), "Лотерея", t1),
                labHistoryRow(studentWithModernHistory, 3, "BLACKJACK", BigDecimal.valueOf(-2.0), "Блэкджек", t1),
                labHistoryRow(studentWithModernHistory, 4, "ROULETTE", BigDecimal.valueOf(4.0), "Рулетка", t1),
                labHistoryRow(studentWithModernHistory, 4, "SLOTS", BigDecimal.valueOf(-1.0), "Слоты", t1),
                labHistoryRow(studentWithModernHistory, 5, "CRASH", BigDecimal.valueOf(2.0), "Краш", t1),
                labHistoryRow(studentWithModernHistory, 5, "DROP", BigDecimal.valueOf(6.0), "Кейс", t1),
                labHistoryRow(studentWithModernHistory, 6, "POKER", BigDecimal.valueOf(-3.0), "Покер", t1),
                labHistoryRow(studentWithModernHistory, 6, "PROMO_CODE", BigDecimal.valueOf(4.0), "Промокод", t1),
                // System-only modern history student: MUST fall back to lab_score_history
                labHistoryRow(studentWithSystemOnlyModern, 1, "ROULETTE", BigDecimal.valueOf(-2.0), "Рулетка", t1)
        ));

        tableRows.put("lab_score_history", List.of(
                // Should be ignored because studentWithModernHistory has non-system student_lab_history rows
                legacyLabRow(studentWithModernHistory, 10, 20, "Старая запись", t3),
                // Should be used because studentWithSystemOnlyModern has only system rows in student_lab_history
                legacyLabRow(studentWithSystemOnlyModern, 5, 15, "Ручная правка из legacy", t3),
                // Should be used for studentWithLegacyOnly (0 rows in student_lab_history)
                legacyLabRow(studentWithLegacyOnly, 10, 14, "Защита старой ЛР", t3),
                legacyLabRow(studentWithLegacyOnly, 14, 14, "Без изменения", t3)
        ));

        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        Map<UUID, ScoreSwingsDto> results = aggregator.aggregateForStudents(
                List.of(studentWithModernHistory, studentWithSystemOnlyModern, studentWithLegacyOnly),
                from,
                to,
                Map.of()
        );

        // Modern student
        ScoreSwingsDto modern = results.get(studentWithModernHistory);
        assertThat(modern.teacherChanges().totalChanges()).isEqualTo(1);
        assertThat(modern.teacherChanges().positiveCount()).isEqualTo(1);
        assertThat(modern.teacherChanges().labNetDelta()).isCloseTo(5.0, within(1e-6));
        assertThat(modern.teacherChanges().biggestBonus()).isNotNull();
        assertThat(modern.teacherChanges().biggestBonus().label()).isEqualTo("ЛР №1");
        assertThat(modern.teacherChanges().biggestBonus().unit()).isEqualTo("LAB");
        // Includes non-system activity timestamps (both defense + zero-delta accept toggle)
        assertThat(modern.labActivityTimestamps()).containsExactlyInAnyOrder(t1, t2);

        // System-only student: picks up manual legacy edit via fallback
        ScoreSwingsDto systemOnly = results.get(studentWithSystemOnlyModern);
        assertThat(systemOnly.teacherChanges().totalChanges()).isEqualTo(1);
        assertThat(systemOnly.teacherChanges().positiveCount()).isEqualTo(1);
        assertThat(systemOnly.teacherChanges().labNetDelta()).isCloseTo(10.0, within(1e-6));
        assertThat(systemOnly.teacherChanges().biggestBonus()).isNotNull();
        assertThat(systemOnly.teacherChanges().biggestBonus().reason()).isEqualTo("Ручная правка из legacy");
        assertThat(systemOnly.labActivityTimestamps()).containsExactly(t3);

        // Legacy-only student: falls back to lab_score_history and ignores 0-delta row
        ScoreSwingsDto legacy = results.get(studentWithLegacyOnly);
        assertThat(legacy.teacherChanges().totalChanges()).isEqualTo(1);
        assertThat(legacy.teacherChanges().positiveCount()).isEqualTo(1);
        assertThat(legacy.teacherChanges().labNetDelta()).isCloseTo(4.0, within(1e-6));
        assertThat(legacy.teacherChanges().biggestBonus().label()).isEqualTo("ЛР (общий балл)");
        assertThat(legacy.labActivityTimestamps()).containsExactly(t3);

        CapturedQuery modernLabQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("student_lab_history"))
                .findFirst()
                .orElseThrow();
        assertThat(modernLabQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(modernLabQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        assertThat(modernLabQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(modernLabQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);

        // Verify fallback query requested both system-only and legacy-only students (and NOT modern)
        // and bound V26-migrated TIMESTAMPTZ parameters as UTC OffsetDateTime with Types.TIMESTAMP_WITH_TIMEZONE
        CapturedQuery legacyQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("lab_score_history"))
                .findFirst()
                .orElseThrow();
        @SuppressWarnings("unchecked")
        Collection<UUID> queriedFallbackIds = (Collection<UUID>) legacyQuery.params().get("studentIds");
        assertThat(queriedFallbackIds).containsExactlyInAnyOrder(studentWithSystemOnlyModern, studentWithLegacyOnly);
        assertThat(legacyQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(legacyQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        assertThat(legacyQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(legacyQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
    }

    @Test
    void parsesGradebookUpdateAuditLogsForKtAndExamOnlyWithoutDoubleCountingLabs() {
        UUID studentId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-12T09:00:00Z");
        Instant t2 = Instant.parse("2026-10-15T14:00:00Z");
        Instant t3 = Instant.parse("2026-10-20T16:00:00Z");

        tableRows.put("audit_logs", List.of(
                // Pure lab change — MUST be ignored
                auditRow(studentId,
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC",
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC,labsChanged=true",
                        t1),
                // Two KT changes in one update (+5 on KT1, -2.5 on KT2) plus labsChanged=true (ignored for lab)
                auditRow(studentId,
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC",
                        "pair=1,kt=[15.00,17.50,0.00,0.00],exam=null,token=ABC,labsChanged=true",
                        t2),
                // Exam set from null to 5
                auditRow(studentId,
                        "pair=1,kt=[15.00,17.50,0.00,0.00],exam=null,token=ABC",
                        "pair=1,kt=[15.00,17.50,0.00,0.00],exam=5,token=ABC,labsChanged=false",
                        t3)
        ));

        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        ScoreSwingsDto result = aggregator.aggregateForStudent(studentId, from, to, 0);
        TeacherChangesDto tc = result.teacherChanges();

        assertThat(tc.ktChangesCount()).isEqualTo(2);
        assertThat(tc.examChangesCount()).isEqualTo(1);
        assertThat(tc.totalChanges()).isEqualTo(3);
        assertThat(tc.positiveCount()).isEqualTo(2);
        assertThat(tc.negativeCount()).isEqualTo(1);
        assertThat(tc.labNetDelta()).isZero();
        assertThat(tc.biggestBonus()).isNotNull();
        assertThat(tc.biggestBonus().label()).isEqualTo("КТ №1");
        assertThat(tc.biggestBonus().unit()).isEqualTo("KT");
        assertThat(tc.biggestBonus().delta()).isCloseTo(5.0, within(1e-6));
        assertThat(tc.biggestPenalty()).isNotNull();
        assertThat(tc.biggestPenalty().label()).isEqualTo("КТ №2");
        assertThat(tc.biggestPenalty().delta()).isCloseTo(-2.5, within(1e-6));

        // Verify V26-migrated TIMESTAMPTZ audit_logs.timestamp is bound as UTC OffsetDateTime with Types.TIMESTAMP_WITH_TIMEZONE
        CapturedQuery auditQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("audit_logs"))
                .findFirst()
                .orElseThrow();
        assertThat(auditQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(auditQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        assertThat(auditQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(auditQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
    }

    @Test
    void excludesExamFromHighlightsAndComparesCtfLabKtByNormalizedImpact() {
        UUID studentExamOnly = UUID.randomUUID();
        UUID studentMixed = UUID.randomUUID();
        UUID teacherId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-12T09:00:00Z");

        tableRows.put("audit_logs", List.of(
                auditRow(studentExamOnly,
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC",
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=5,token=ABC,labsChanged=false",
                        t1),
                auditRow(studentExamOnly,
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=5,token=ABC",
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC,labsChanged=false",
                        t1.plusSeconds(60)),
                auditRow(studentMixed,
                        "pair=1,kt=[10.00,20.00,0.00,0.00],exam=null,token=ABC",
                        "pair=1,kt=[19.00,20.00,0.00,0.00],exam=5,token=ABC,labsChanged=false",
                        t1)
        ));
        tableRows.put("score_adjustments", List.of(
                scoreAdjRow(studentMixed, 8, "CTF +8", teacherId, t1),
                scoreAdjRow(studentMixed, -8, "CTF -8", teacherId, t1)
        ));
        tableRows.put("student_lab_history", List.of(
                labHistoryRow(studentMixed, 1, "DEFENSE", BigDecimal.valueOf(10.0), "ЛР +10", t1),
                labHistoryRow(studentMixed, 2, "DEFENSE", BigDecimal.valueOf(-10.0), "ЛР -10", t1)
        ));

        Map<UUID, ScoreSwingsDto> results = aggregator.aggregateForStudents(
                List.of(studentExamOnly, studentMixed),
                null,
                null,
                Map.of()
        );

        // Exam-only changes still count in totals, never in biggestBonus / biggestPenalty
        TeacherChangesDto examOnly = results.get(studentExamOnly).teacherChanges();
        assertThat(examOnly.examChangesCount()).isEqualTo(2);
        assertThat(examOnly.positiveCount()).isEqualTo(1);
        assertThat(examOnly.negativeCount()).isEqualTo(1);
        assertThat(examOnly.totalChanges()).isEqualTo(2);
        assertThat(examOnly.biggestBonus()).isNull();
        assertThat(examOnly.biggestPenalty()).isNull();

        // Normalized impact:
        // bonus: KT +9 (9/100=0.09) > CTF +8 (0.08) > LAB +10 (10/143=0.0699)
        // penalty: CTF -8 (0.08) > LAB -10 (10/143=0.0699)
        // Raw delta and unit are preserved in highlights.
        TeacherChangesDto mixed = results.get(studentMixed).teacherChanges();
        assertThat(mixed.examChangesCount()).isEqualTo(1);
        assertThat(mixed.biggestBonus()).isNotNull();
        assertThat(mixed.biggestBonus().unit()).isEqualTo("KT");
        assertThat(mixed.biggestBonus().delta()).isCloseTo(9.0, within(1e-6));
        assertThat(mixed.biggestPenalty()).isNotNull();
        assertThat(mixed.biggestPenalty().unit()).isEqualTo("CTF");
        assertThat(mixed.biggestPenalty().delta()).isCloseTo(-8.0, within(1e-6));
    }

    @Test
    void countsPromoClaimsSeparatelyAndComputesTotalSwingEvents() {
        UUID studentId = UUID.randomUUID();
        UUID teacherId = UUID.randomUUID();
        Instant from = Instant.parse("2026-09-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-31T23:59:59Z");
        Instant t1 = Instant.parse("2026-10-01T10:00:00Z");

        tableRows.put("score_adjustments", List.of(
                scoreAdjRow(studentId, 5, "Помощь на паре", teacherId, t1)
        ));
        tableRows.put("promo_code_claims", List.of(
                promoRow(studentId, "CTF10", "ADD_CTF", BigDecimal.valueOf(10.0),
                        "[{\"source\":\"CTF\",\"slot\":null,\"delta\":10.0,\"previousValue\":5.0,\"newValue\":15.0}]", t1),
                promoRow(studentId, "LABBONUS", "ADD_LAB", BigDecimal.valueOf(3.5),
                        "[{\"source\":\"LAB\",\"slot\":2,\"delta\":3.5,\"previousValue\":10.0,\"newValue\":13.5}]", t1),
                promoRow(studentId, "KTFALL", "ADD_KT", BigDecimal.valueOf(2.0), "[]", t1)
        ));

        ScoreSwingsDto result = aggregator.aggregateForStudent(studentId, from, to, 14);
        PromoChangesDto promo = result.promoChanges();

        assertThat(result.teacherChanges().totalChanges()).isEqualTo(1);
        assertThat(promo.redeemedCount()).isEqualTo(3);
        assertThat(promo.ctfBonusTotal()).isCloseTo(10.0, within(1e-6));
        assertThat(promo.labBonusTotal()).isCloseTo(3.5, within(1e-6));
        assertThat(promo.ktBonusTotal()).isCloseTo(2.0, within(1e-6));
        assertThat(promo.bonusSummaries()).hasSize(3);
        assertThat(promo.bonusSummaries().get(0)).contains("CTF10").contains("CTF");
        assertThat(result.casinoChangesCount()).isEqualTo(14);
        assertThat(result.totalScoreSwingEvents()).isEqualTo(1 + 3 + 14);

        CapturedQuery promoQuery = capturedQueries.stream()
                .filter(q -> q.sql().contains("promo_code_claims"))
                .findFirst()
                .orElseThrow();
        assertThat(promoQuery.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        assertThat(promoQuery.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        assertThat(promoQuery.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        assertThat(promoQuery.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
    }

    private List<Map<String, Object>> rowsForSql(String sql, Map<String, Object> params) {
        String key;
        if (sql.contains("score_adjustments")) {
            key = "score_adjustments";
        } else if (sql.contains("student_lab_history")) {
            key = "student_lab_history";
        } else if (sql.contains("lab_score_history")) {
            key = "lab_score_history";
        } else if (sql.contains("audit_logs")) {
            key = "audit_logs";
        } else if (sql.contains("promo_code_claims")) {
            key = "promo_code_claims";
        } else {
            return List.of();
        }
        List<Map<String, Object>> all = tableRows.getOrDefault(key, List.of());
        if (params.containsKey("studentIds")) {
            @SuppressWarnings("unchecked")
            Collection<UUID> ids = (Collection<UUID>) params.get("studentIds");
            return all.stream().filter(r -> ids.contains(r.get("student_id"))).toList();
        }
        if (params.containsKey("targetObjects")) {
            @SuppressWarnings("unchecked")
            Collection<String> targets = (Collection<String>) params.get("targetObjects");
            return all.stream().filter(r -> targets.contains(r.get("target_object"))).toList();
        }
        return all;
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
        lenient().when(rs.getInt(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            return val == null ? 0 : ((Number) val).intValue();
        });
        lenient().when(rs.getBigDecimal(anyString())).thenAnswer(inv -> {
            Object val = row.get(inv.getArgument(0));
            if (val == null) return null;
            if (val instanceof BigDecimal bd) return bd;
            return BigDecimal.valueOf(((Number) val).doubleValue());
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

    private static Map<String, Object> scoreAdjRow(UUID studentId, int points, String reason, UUID createdBy, Instant at) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("points", points);
        row.put("reason", reason);
        row.put("created_by_user_id", createdBy);
        row.put("created_at", Timestamp.from(at));
        return row;
    }

    private static Map<String, Object> labHistoryRow(UUID studentId, int labNum, String source, BigDecimal delta, String reason, Instant at) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("lab_number", labNum);
        row.put("source", source);
        row.put("delta", delta);
        row.put("reason", reason);
        row.put("created_at", Timestamp.from(at));
        return row;
    }

    private static Map<String, Object> legacyLabRow(UUID studentId, int oldScore, int newScore, String reason, Instant at) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("old_score", oldScore);
        row.put("new_score", newScore);
        row.put("reason", reason);
        row.put("created_at", Timestamp.from(at));
        return row;
    }

    private static Map<String, Object> auditRow(UUID studentId, String oldVal, String newVal, Instant at) {
        Map<String, Object> row = new HashMap<>();
        row.put("target_object", "STUDENT:" + studentId);
        row.put("old_value", oldVal);
        row.put("new_value", newVal);
        row.put("timestamp", Timestamp.from(at));
        return row;
    }

    private static Map<String, Object> promoRow(UUID studentId, String code, String modType, BigDecimal appliedDelta, String allocations, Instant at) {
        Map<String, Object> row = new HashMap<>();
        row.put("student_id", studentId);
        row.put("code", code);
        row.put("modifier_type", modType);
        row.put("applied_delta", appliedDelta);
        row.put("allocations", allocations);
        row.put("claimed_at", Timestamp.from(at));
        return row;
    }
}
