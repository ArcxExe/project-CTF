package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.PromoChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SwingHighlightDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.TeacherChangesDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Batched aggregator for "Качели баллов" separating manual teacher adjustments,
 * promo code redemptions, and casino mutations without double counting.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class WrappedScoreSwingsAggregator {

    private static final String UNIT_CTF = "CTF";
    private static final String UNIT_LAB = "LAB";
    private static final String UNIT_KT = "KT";
    private static final String UNIT_EXAM = "EXAM";
    private static final String STUDENT_TARGET_PREFIX = "STUDENT:";
    private static final double EPSILON = 1e-6;

    private static final List<String> SYSTEM_ADJUSTMENT_MARKERS = List.of(
            "промокод",
            "додеп",
            "покер",
            "ctf-drop",
            "ctf-дроп",
            "лотерея",
            "колесо"
    );

    private static final Pattern KT_PATTERN = Pattern.compile("kt=\\[([^\\]]*)]");
    private static final Pattern EXAM_PATTERN = Pattern.compile("exam=([^,\\s]+)");
    private static final TypeReference<List<LotteryAllocation>> ALLOCATION_LIST_TYPE = new TypeReference<>() {};

    private final JdbcClient db;
    private final ObjectMapper objectMapper;

    public ScoreSwingsDto aggregateForStudent(UUID studentId, Instant from, Instant to, int casinoChangesCount) {
        if (studentId == null) {
            return emptyDto(Math.max(0, casinoChangesCount));
        }
        return aggregateForStudents(List.of(studentId), from, to, Map.of(studentId, casinoChangesCount))
                .getOrDefault(studentId, emptyDto(Math.max(0, casinoChangesCount)));
    }

    public Map<UUID, ScoreSwingsDto> aggregateForStudents(
            Collection<UUID> studentIds,
            Instant from,
            Instant to,
            Map<UUID, Integer> casinoChangesByStudent
    ) {
        if (studentIds == null || studentIds.isEmpty()) {
            return Map.of();
        }
        List<UUID> distinctIds = studentIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return Map.of();
        }

        Map<UUID, StudentSwingsAcc> accByStudent = new LinkedHashMap<>(distinctIds.size());
        for (UUID id : distinctIds) {
            accByStudent.put(id, new StudentSwingsAcc());
        }

        loadManualScoreAdjustments(distinctIds, from, to, accByStudent);
        Set<UUID> studentsWithNonSystemLabHistory = loadStudentLabHistory(distinctIds, from, to, accByStudent);
        List<UUID> fallbackIds = distinctIds.stream()
                .filter(id -> !studentsWithNonSystemLabHistory.contains(id))
                .toList();
        if (!fallbackIds.isEmpty()) {
            loadLegacyLabScoreHistory(fallbackIds, from, to, accByStudent);
        }
        loadGradebookAuditLogs(distinctIds, from, to, accByStudent);
        loadPromoCodeClaims(distinctIds, from, to, accByStudent);

        Map<UUID, ScoreSwingsDto> result = new LinkedHashMap<>(distinctIds.size());
        for (UUID id : distinctIds) {
            int casinoChanges = casinoChangesByStudent == null
                    ? 0
                    : Math.max(0, casinoChangesByStudent.getOrDefault(id, 0));
            result.put(id, accByStudent.get(id).toDto(casinoChanges));
        }
        return result;
    }

    private void loadManualScoreAdjustments(
            List<UUID> studentIds,
            Instant from,
            Instant to,
            Map<UUID, StudentSwingsAcc> accByStudent
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT student_id, points, reason, created_by_user_id, created_at
                FROM score_adjustments
                WHERE student_id IN (:studentIds)
                  AND created_by_user_id IS NOT NULL
                """);
        appendTimeRange(sql, "created_at", from, to);

        var spec = db.sql(sql.toString()).param("studentIds", studentIds);
        spec = bindTimeRange(spec, from, to);

        List<ScoreAdjustmentRow> rows = spec.query((rs, rowNum) -> new ScoreAdjustmentRow(
                rs.getObject("student_id", UUID.class),
                rs.getInt("points"),
                rs.getString("reason"),
                rs.getObject("created_by_user_id", UUID.class),
                toInstant(rs.getTimestamp("created_at"))
        )).list();

        for (ScoreAdjustmentRow row : rows) {
            StudentSwingsAcc acc = accByStudent.get(row.studentId());
            if (acc == null || row.createdByUserId() == null || row.points() == 0) {
                continue;
            }
            if (isSystemAdjustmentReason(row.reason())) {
                continue;
            }
            String reason = blankToDefault(row.reason(), "Ручная правка преподавателя");
            double delta = row.points();
            acc.recordTeacherDelta("Баллы CTF", delta, UNIT_CTF, reason, row.createdAt());
            acc.ctfNetDelta = round2(acc.ctfNetDelta + delta);
        }
    }

    private Set<UUID> loadStudentLabHistory(
            List<UUID> studentIds,
            Instant from,
            Instant to,
            Map<UUID, StudentSwingsAcc> accByStudent
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT student_id, lab_number, source, delta, reason, created_at
                FROM student_lab_history
                WHERE student_id IN (:studentIds)
                """);
        appendTimeRange(sql, "created_at", from, to);

        var spec = db.sql(sql.toString()).param("studentIds", studentIds);
        spec = bindTimeRange(spec, from, to);

        List<LabHistoryRow> rows = spec.query((rs, rowNum) -> new LabHistoryRow(
                rs.getObject("student_id", UUID.class),
                rs.getInt("lab_number"),
                rs.getString("source"),
                toDouble(rs.getBigDecimal("delta")),
                rs.getString("reason"),
                toInstant(rs.getTimestamp("created_at"))
        )).list();

        Set<UUID> studentsWithNonSystemRows = new HashSet<>();
        for (LabHistoryRow row : rows) {
            if (row.studentId() == null) {
                continue;
            }
            StudentSwingsAcc acc = accByStudent.get(row.studentId());
            if (acc == null) {
                continue;
            }
            LabHistorySource source = parseLabHistorySource(row.source());
            if (source == null || source.isSystemSource()) {
                continue;
            }
            studentsWithNonSystemRows.add(row.studentId());
            if (row.createdAt() != null) {
                acc.labActivityTimestamps.add(row.createdAt());
            }
            if (Math.abs(row.delta()) <= EPSILON) {
                continue;
            }
            String label = row.labNumber() > 0 ? "ЛР №" + row.labNumber() : "ЛР";
            String reason = blankToDefault(row.reason(), "Изменение баллов за ЛР");
            acc.recordTeacherDelta(label, row.delta(), UNIT_LAB, reason, row.createdAt());
            acc.labNetDelta = round2(acc.labNetDelta + row.delta());
        }
        return studentsWithNonSystemRows;
    }

    private void loadLegacyLabScoreHistory(
            List<UUID> fallbackStudentIds,
            Instant from,
            Instant to,
            Map<UUID, StudentSwingsAcc> accByStudent
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT student_id, old_score, new_score, reason, created_at
                FROM lab_score_history
                WHERE student_id IN (:studentIds)
                """);
        appendTimeRange(sql, "created_at", from, to);

        var spec = db.sql(sql.toString()).param("studentIds", fallbackStudentIds);
        spec = bindLocalTimeRange(spec, from, to);

        List<LegacyLabHistoryRow> rows = spec.query((rs, rowNum) -> new LegacyLabHistoryRow(
                rs.getObject("student_id", UUID.class),
                rs.getInt("old_score"),
                rs.getInt("new_score"),
                rs.getString("reason"),
                toInstant(rs.getTimestamp("created_at"))
        )).list();

        for (LegacyLabHistoryRow row : rows) {
            StudentSwingsAcc acc = accByStudent.get(row.studentId());
            if (acc == null) {
                continue;
            }
            double delta = row.newScore() - row.oldScore();
            if (Math.abs(delta) <= EPSILON) {
                continue;
            }
            if (row.createdAt() != null) {
                acc.labActivityTimestamps.add(row.createdAt());
            }
            String reason = blankToDefault(row.reason(), "Изменение баллов за ЛР");
            acc.recordTeacherDelta("ЛР (общий балл)", delta, UNIT_LAB, reason, row.createdAt());
            acc.labNetDelta = round2(acc.labNetDelta + delta);
        }
    }

    private void loadGradebookAuditLogs(
            List<UUID> studentIds,
            Instant from,
            Instant to,
            Map<UUID, StudentSwingsAcc> accByStudent
    ) {
        Map<String, UUID> targetToStudent = new HashMap<>(studentIds.size());
        List<String> targetObjects = new ArrayList<>(studentIds.size());
        for (UUID id : studentIds) {
            String target = STUDENT_TARGET_PREFIX + id;
            targetToStudent.put(target, id);
            targetObjects.add(target);
        }

        StringBuilder sql = new StringBuilder("""
                SELECT target_object, old_value, new_value, timestamp
                FROM audit_logs
                WHERE action_type = 'GRADEBOOK_UPDATE'
                  AND target_object IN (:targetObjects)
                """);
        appendTimeRange(sql, "timestamp", from, to);

        var spec = db.sql(sql.toString()).param("targetObjects", targetObjects);
        spec = bindLocalTimeRange(spec, from, to);

        List<AuditLogRow> rows = spec.query((rs, rowNum) -> new AuditLogRow(
                rs.getString("target_object"),
                rs.getString("old_value"),
                rs.getString("new_value"),
                toInstant(rs.getTimestamp("timestamp"))
        )).list();

        for (AuditLogRow row : rows) {
            UUID studentId = targetToStudent.get(row.targetObject());
            StudentSwingsAcc acc = studentId == null ? null : accByStudent.get(studentId);
            if (acc == null || row.oldValue() == null || row.newValue() == null) {
                continue;
            }
            compareKtSnapshots(row.oldValue(), row.newValue(), row.timestamp(), acc);
            compareExamSnapshots(row.oldValue(), row.newValue(), row.timestamp(), acc);
        }
    }

    private void loadPromoCodeClaims(
            List<UUID> studentIds,
            Instant from,
            Instant to,
            Map<UUID, StudentSwingsAcc> accByStudent
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT c.student_id, p.code, p.modifier_type, c.applied_delta, c.allocations::text AS allocations, c.claimed_at
                FROM promo_code_claims c
                LEFT JOIN promo_codes p ON p.id = c.promo_code_id
                WHERE c.student_id IN (:studentIds)
                """);
        appendTimeRange(sql, "c.claimed_at", from, to);

        var spec = db.sql(sql.toString()).param("studentIds", studentIds);
        spec = bindTimeRange(spec, from, to);

        List<PromoClaimRow> rows = spec.query((rs, rowNum) -> new PromoClaimRow(
                rs.getObject("student_id", UUID.class),
                rs.getString("code"),
                rs.getString("modifier_type"),
                rs.getBigDecimal("applied_delta"),
                rs.getString("allocations"),
                toInstant(rs.getTimestamp("claimed_at"))
        )).list();

        for (PromoClaimRow row : rows) {
            StudentSwingsAcc acc = accByStudent.get(row.studentId());
            if (acc == null) {
                continue;
            }
            acc.promoRedeemedCount++;
            String code = blankToDefault(row.code(), "PROMO");
            List<LotteryAllocation> allocations = parseAllocations(row.allocations());
            if (!allocations.isEmpty()) {
                double ctf = 0.0;
                double lab = 0.0;
                double kt = 0.0;
                for (LotteryAllocation alloc : allocations) {
                    if (alloc == null || alloc.source() == null || !Double.isFinite(alloc.delta())) {
                        continue;
                    }
                    switch (alloc.source()) {
                        case CTF -> ctf += alloc.delta();
                        case LAB -> lab += alloc.delta();
                        case KT -> kt += alloc.delta();
                    }
                }
                acc.promoCtfTotal = round2(acc.promoCtfTotal + ctf);
                acc.promoLabTotal = round2(acc.promoLabTotal + lab);
                acc.promoKtTotal = round2(acc.promoKtTotal + kt);
                acc.promoSummaries.add(formatPromoSummary(code, ctf, lab, kt, row.modifierType()));
            } else {
                double delta = toDouble(row.appliedDelta());
                String modType = row.modifierType() == null ? "" : row.modifierType().trim().toUpperCase(Locale.ROOT);
                double ctf = 0.0;
                double lab = 0.0;
                double kt = 0.0;
                if (modType.endsWith("_CTF") || modType.startsWith("FIXED_")) {
                    ctf = delta;
                    acc.promoCtfTotal = round2(acc.promoCtfTotal + delta);
                } else if (modType.endsWith("_LAB")) {
                    lab = delta;
                    acc.promoLabTotal = round2(acc.promoLabTotal + delta);
                } else if (modType.endsWith("_KT")) {
                    kt = delta;
                    acc.promoKtTotal = round2(acc.promoKtTotal + delta);
                }
                acc.promoSummaries.add(formatPromoSummary(code, ctf, lab, kt, modType));
            }
        }
    }

    private void compareKtSnapshots(String oldValue, String newValue, Instant at, StudentSwingsAcc acc) {
        double[] oldKt = parseKtArray(oldValue);
        double[] newKt = parseKtArray(newValue);
        if (oldKt == null || newKt == null) {
            return;
        }
        int len = Math.min(oldKt.length, newKt.length);
        for (int i = 0; i < len; i++) {
            double delta = round2(newKt[i] - oldKt[i]);
            if (Math.abs(delta) <= EPSILON) {
                continue;
            }
            acc.ktChangesCount++;
            acc.recordTeacherDelta("КТ №" + (i + 1), delta, UNIT_KT, "Правка КТ в ведомости", at);
        }
    }

    private void compareExamSnapshots(String oldValue, String newValue, Instant at, StudentSwingsAcc acc) {
        ExamParseResult oldExamResult = parseExam(oldValue);
        ExamParseResult newExamResult = parseExam(newValue);
        if (!oldExamResult.found() || !newExamResult.found()) {
            return;
        }
        Integer oldExam = oldExamResult.value();
        Integer newExam = newExamResult.value();
        if (Objects.equals(oldExam, newExam)) {
            return;
        }
        acc.examChangesCount++;
        if (oldExam != null && newExam != null) {
            double delta = newExam - oldExam;
            acc.recordTeacherDelta("Экзамен", delta, UNIT_EXAM, "Изменение оценки за экзамен", at);
        } else if (newExam != null) {
            acc.recordTeacherDelta("Экзамен", newExam.doubleValue(), UNIT_EXAM, "Выставлена оценка за экзамен", at);
        } else {
            acc.recordTeacherDelta("Экзамен", -oldExam.doubleValue(), UNIT_EXAM, "Снята оценка за экзамен", at);
        }
    }

    static boolean isSystemAdjustmentReason(String reason) {
        if (reason == null || reason.isBlank()) {
            return false;
        }
        String lower = reason.toLowerCase(Locale.ROOT);
        for (String marker : SYSTEM_ADJUSTMENT_MARKERS) {
            if (lower.contains(marker)) {
                return true;
            }
        }
        return false;
    }

    private static LabHistorySource parseLabHistorySource(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return LabHistorySource.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    private static double[] parseKtArray(String snapshot) {
        Matcher matcher = KT_PATTERN.matcher(snapshot);
        if (!matcher.find()) {
            return null;
        }
        String body = matcher.group(1).trim();
        if (body.isEmpty()) {
            return null;
        }
        String[] parts = body.split(",");
        double[] values = new double[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try {
                values[i] = Double.parseDouble(parts[i].trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return values;
    }

    private static ExamParseResult parseExam(String snapshot) {
        Matcher matcher = EXAM_PATTERN.matcher(snapshot);
        if (!matcher.find()) {
            return new ExamParseResult(false, null);
        }
        String raw = matcher.group(1).trim();
        if (raw.isEmpty() || raw.equalsIgnoreCase("null")) {
            return new ExamParseResult(true, null);
        }
        try {
            return new ExamParseResult(true, Integer.parseInt(raw));
        } catch (NumberFormatException ignored) {
            return new ExamParseResult(false, null);
        }
    }

    private List<LotteryAllocation> parseAllocations(String rawJson) {
        if (rawJson == null || rawJson.isBlank() || "[]".equals(rawJson.trim())) {
            return List.of();
        }
        try {
            List<LotteryAllocation> parsed = objectMapper.readValue(rawJson, ALLOCATION_LIST_TYPE);
            return parsed == null ? List.of() : parsed;
        } catch (JacksonException ignored) {
            return List.of();
        }
    }

    private static String formatPromoSummary(String code, double ctf, double lab, double kt, String modifierType) {
        List<String> parts = new ArrayList<>();
        if (Math.abs(ctf) > EPSILON) {
            parts.add(formatSigned(ctf) + " " + UNIT_CTF);
        }
        if (Math.abs(lab) > EPSILON) {
            parts.add(formatSigned(lab) + " " + UNIT_LAB);
        }
        if (Math.abs(kt) > EPSILON) {
            parts.add(formatSigned(kt) + " " + UNIT_KT);
        }
        if (parts.isEmpty() && "EXAM_GRADE".equalsIgnoreCase(modifierType)) {
            parts.add("оценка за экзамен");
        }
        return parts.isEmpty() ? code : code + " (" + String.join(", ", parts) + ")";
    }

    private static String formatSigned(double value) {
        double rounded = round2(value);
        String prefix = rounded > 0 ? "+" : "";
        if (Math.abs(rounded - Math.rint(rounded)) <= EPSILON) {
            return prefix + (long) Math.rint(rounded);
        }
        return prefix + String.format(Locale.US, "%.2f", rounded);
    }

    private static void appendTimeRange(StringBuilder sql, String column, Instant from, Instant to) {
        if (from != null) {
            sql.append(" AND ").append(column).append(" >= :from");
        }
        if (to != null) {
            sql.append(" AND ").append(column).append(" <= :to");
        }
    }

    private static JdbcClient.StatementSpec bindTimeRange(JdbcClient.StatementSpec spec, Instant from, Instant to) {
        JdbcClient.StatementSpec bound = spec;
        if (from != null) {
            bound = bound.param("from", OffsetDateTime.ofInstant(from, ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
        }
        if (to != null) {
            bound = bound.param("to", OffsetDateTime.ofInstant(to, ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
        }
        return bound;
    }

    private static JdbcClient.StatementSpec bindLocalTimeRange(JdbcClient.StatementSpec spec, Instant from, Instant to) {
        JdbcClient.StatementSpec bound = spec;
        if (from != null) {
            bound = bound.param("from", LocalDateTime.ofInstant(from, ZoneOffset.UTC), Types.TIMESTAMP);
        }
        if (to != null) {
            bound = bound.param("to", LocalDateTime.ofInstant(to, ZoneOffset.UTC), Types.TIMESTAMP);
        }
        return bound;
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    private static double toDouble(BigDecimal value) {
        return value == null ? 0.0 : value.doubleValue();
    }

    private static double round2(double value) {
        if (!Double.isFinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String blankToDefault(String value, String fallback) {
        return (value == null || value.isBlank()) ? fallback : value.trim();
    }

    public static ScoreSwingsDto emptyDto(int casinoChangesCount) {
        int safeCasino = Math.max(0, casinoChangesCount);
        return new ScoreSwingsDto(
                new TeacherChangesDto(0, 0, 0, 0.0, 0.0, 0, 0, null, null),
                new PromoChangesDto(0, List.of(), 0.0, 0.0, 0.0),
                safeCasino,
                safeCasino,
                List.of()
        );
    }

    private record ScoreAdjustmentRow(UUID studentId, int points, String reason, UUID createdByUserId, Instant createdAt) {}
    private record LabHistoryRow(UUID studentId, int labNumber, String source, double delta, String reason, Instant createdAt) {}
    private record LegacyLabHistoryRow(UUID studentId, int oldScore, int newScore, String reason, Instant createdAt) {}
    private record AuditLogRow(String targetObject, String oldValue, String newValue, Instant timestamp) {}
    private record PromoClaimRow(UUID studentId, String code, String modifierType, BigDecimal appliedDelta, String allocations, Instant claimedAt) {}
    private record ExamParseResult(boolean found, Integer value) {}

    private static final class StudentSwingsAcc {
        int totalChanges;
        int positiveCount;
        int negativeCount;
        double ctfNetDelta;
        double labNetDelta;
        int ktChangesCount;
        int examChangesCount;
        SwingHighlightDto biggestBonus;
        SwingHighlightDto biggestPenalty;

        int promoRedeemedCount;
        final List<String> promoSummaries = new ArrayList<>();
        double promoCtfTotal;
        double promoLabTotal;
        double promoKtTotal;

        final List<Instant> labActivityTimestamps = new ArrayList<>();

        void recordTeacherDelta(String label, double delta, String unit, String reason, Instant at) {
            double rounded = round2(delta);
            if (Math.abs(rounded) <= EPSILON) {
                return;
            }
            totalChanges++;
            boolean rankableHighlight = !UNIT_EXAM.equals(unit);
            double impact = normalizedImpact(rounded, unit);
            if (rounded > 0) {
                positiveCount++;
                if (rankableHighlight && (biggestBonus == null || impact > normalizedImpact(biggestBonus.delta(), biggestBonus.unit()))) {
                    biggestBonus = new SwingHighlightDto(label, rounded, unit, reason, at);
                }
            } else {
                negativeCount++;
                if (rankableHighlight && (biggestPenalty == null || impact > normalizedImpact(biggestPenalty.delta(), biggestPenalty.unit()))) {
                    biggestPenalty = new SwingHighlightDto(label, rounded, unit, reason, at);
                }
            }
        }

        private static double normalizedImpact(double delta, String unit) {
            double scale = switch (unit) {
                case UNIT_LAB -> 143.0;
                case UNIT_KT, UNIT_CTF -> 100.0;
                default -> 0.0;
            };
            return scale <= 0.0 ? 0.0 : Math.abs(delta) / scale;
        }

        ScoreSwingsDto toDto(int casinoChangesCount) {
            int safeCasino = Math.max(0, casinoChangesCount);
            TeacherChangesDto teacher = new TeacherChangesDto(
                    totalChanges,
                    positiveCount,
                    negativeCount,
                    round2(ctfNetDelta),
                    round2(labNetDelta),
                    ktChangesCount,
                    examChangesCount,
                    biggestBonus,
                    biggestPenalty
            );
            PromoChangesDto promo = new PromoChangesDto(
                    promoRedeemedCount,
                    List.copyOf(promoSummaries),
                    round2(promoCtfTotal),
                    round2(promoLabTotal),
                    round2(promoKtTotal)
            );
            return new ScoreSwingsDto(
                    teacher,
                    promo,
                    safeCasino,
                    totalChanges + promoRedeemedCount + safeCasino,
                    List.copyOf(labActivityTimestamps)
            );
        }
    }
}
