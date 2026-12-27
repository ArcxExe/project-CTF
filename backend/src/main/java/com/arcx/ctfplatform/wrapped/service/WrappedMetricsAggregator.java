package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CategoryBreakdownDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.FastestSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StubbornSolveDto;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Batched aggregator for CTF stats, 24-hour activity rhythm, social footprint,
 * and standard competition ranking (1, 1, 3).
 */
@Service
@Transactional(readOnly = true)
public class WrappedMetricsAggregator {

    private static final String DEFAULT_CATEGORY = "Другое";
    private static final Duration MIN_SOLVE_DURATION = Duration.ofSeconds(1);
    private static final Duration MAX_SOLVE_DURATION = Duration.ofDays(7);
    private static final double SCORE_EPSILON = 1e-9;

    private static final String[] RUSSIAN_DAY_NAMES = {
            "",
            "Понедельник",
            "Вторник",
            "Среда",
            "Четверг",
            "Пятница",
            "Суббота",
            "Воскресенье"
    };

    private final JdbcClient db;
    private final ZoneId zoneId;

    public WrappedMetricsAggregator(
            JdbcClient db,
            @Value("${app.notifications.timezone:}") String timezone
    ) {
        this.db = db;
        this.zoneId = resolveZone(timezone);
    }

    public ZoneId getZoneId() {
        return zoneId;
    }

    public record RankResult(int rank, int total, double percentile) {}

    public RhythmDto aggregateRhythm(List<Instant> timestamps, ZoneId targetZoneId) {
        int[] hourly = new int[24];
        if (timestamps == null || timestamps.isEmpty()) {
            return new RhythmDto(hourly, null, null, null, 0.0, 0, 0, 0);
        }

        ZoneId effectiveZone = targetZoneId != null ? targetZoneId : zoneId;
        int[] dayCounts = new int[8];
        int nightCount = 0;
        int total = 0;
        TreeSet<LocalDate> activeDates = new TreeSet<>();

        for (Instant ts : timestamps) {
            if (ts == null) {
                continue;
            }
            ZonedDateTime zdt = ts.atZone(effectiveZone);
            int hour = zdt.getHour();
            int dow = zdt.getDayOfWeek().getValue();
            hourly[hour]++;
            dayCounts[dow]++;
            if (hour >= 22 || hour < 6) {
                nightCount++;
            }
            activeDates.add(zdt.toLocalDate());
            total++;
        }

        if (total == 0) {
            return new RhythmDto(hourly, null, null, null, 0.0, 0, 0, 0);
        }

        Integer peakHour = null;
        int peakHourCount = 0;
        for (int hour = 0; hour < 24; hour++) {
            if (hourly[hour] > peakHourCount) {
                peakHourCount = hourly[hour];
                peakHour = hour;
            }
        }

        Integer peakDay = null;
        int peakDayCount = 0;
        for (int dow = 1; dow <= 7; dow++) {
            if (dayCounts[dow] > peakDayCount) {
                peakDayCount = dayCounts[dow];
                peakDay = dow;
            }
        }

        String peakDayName = peakDay == null ? null : RUSSIAN_DAY_NAMES[peakDay];
        double nightPercent = round1(nightCount * 100.0 / total);
        int longestStreak = computeLongestStreak(activeDates);

        return new RhythmDto(
                hourly,
                peakHour,
                peakDay,
                peakDayName,
                nightPercent,
                activeDates.size(),
                longestStreak,
                total
        );
    }

    public Map<UUID, CtfStatsDto> aggregateCtfForStudents(Collection<UUID> studentIds, Instant from, Instant to) {
        List<UUID> distinctIds = distinctNonNullIds(studentIds);
        if (distinctIds.isEmpty()) {
            return Map.of();
        }

        Map<UUID, StudentCtfAcc> accByStudent = new LinkedHashMap<>(distinctIds.size());
        for (UUID id : distinctIds) {
            accByStudent.put(id, new StudentCtfAcc());
        }

        StringBuilder attemptsSql = new StringBuilder("""
                SELECT a.student_id, a.competition_id, a.task_id, a.is_correct, a.submitted_at,
                       t.title AS task_title, t.category AS task_category
                FROM attempts a
                JOIN competitions c ON c.id = a.competition_id
                JOIN ctf_tasks t ON t.id = a.task_id
                WHERE a.student_id IN (:studentIds)
                  AND c.status <> 'DRAFT'
                  AND c.test_mode = FALSE
                """);
        appendTimeRange(attemptsSql, "a.submitted_at", from, to);
        attemptsSql.append(" ORDER BY a.submitted_at ASC, a.id ASC");

        var attemptsSpec = db.sql(attemptsSql.toString()).param("studentIds", distinctIds);
        attemptsSpec = bindTimeRange(attemptsSpec, from, to);

        List<AttemptRow> attemptRows = attemptsSpec.query((rs, rowNum) -> new AttemptRow(
                rs.getObject("student_id", UUID.class),
                rs.getObject("competition_id", UUID.class),
                rs.getObject("task_id", UUID.class),
                rs.getBoolean("is_correct"),
                toInstant(rs.getTimestamp("submitted_at")),
                rs.getString("task_title"),
                rs.getString("task_category")
        )).list();

        Set<UUID> solvedTaskIds = new HashSet<>();
        Set<UUID> solvedCompIds = new HashSet<>();

        for (AttemptRow row : attemptRows) {
            StudentCtfAcc acc = accByStudent.get(row.studentId());
            if (acc == null || row.submittedAt() == null || row.competitionId() == null || row.taskId() == null) {
                continue;
            }
            acc.totalAttempts++;
            if (row.isCorrect()) {
                acc.correctAttempts++;
            }
            acc.activityTimestamps.add(row.submittedAt());

            TaskKey key = new TaskKey(row.competitionId(), row.taskId());
            TaskAttemptSeq seq = acc.sequences.computeIfAbsent(
                    key,
                    ignored -> new TaskAttemptSeq(row.taskTitle(), normalizeCategory(row.taskCategory()))
            );
            if (!seq.solved) {
                seq.attemptsUntilSolve++;
                if (row.isCorrect()) {
                    seq.solved = true;
                    seq.firstCorrectAt = row.submittedAt();
                    solvedTaskIds.add(row.taskId());
                    solvedCompIds.add(row.competitionId());
                } else {
                    seq.wrongBeforeSolve++;
                }
            }
        }

        Map<TaskKey, Instant> globalFirstBloods = solvedTaskIds.isEmpty()
                ? Map.of()
                : loadGlobalFirstBloods(solvedCompIds, solvedTaskIds, from, to);
        Map<StudentTaskKey, Instant> taskOpens = solvedTaskIds.isEmpty()
                ? Map.of()
                : loadStudentTaskOpens(distinctIds, solvedTaskIds);

        Map<UUID, CtfStatsDto> result = new LinkedHashMap<>(distinctIds.size());
        for (UUID id : distinctIds) {
            result.put(id, accByStudent.get(id).toDto(id, globalFirstBloods, taskOpens));
        }
        return result;
    }

    public Map<UUID, SocialStatsDto> aggregateSocialForStudents(Collection<UUID> studentIds, Instant from, Instant to) {
        List<UUID> distinctIds = distinctNonNullIds(studentIds);
        if (distinctIds.isEmpty()) {
            return Map.of();
        }

        Map<UUID, Integer> messagesByStudent = loadStudentCountMap("""
                SELECT c.student_id AS student_id, COUNT(*) AS cnt
                FROM chat_messages m
                JOIN chat_conversations c ON c.id = m.conversation_id
                WHERE c.student_id IN (:studentIds)
                  AND m.from_teacher = FALSE
                """, "m.sent_at", "c.student_id", distinctIds, from, to);

        Map<UUID, Integer> aiQuestionsByStudent = loadStudentCountMap("""
                SELECT s.id AS student_id, COUNT(*) AS cnt
                FROM ai_chat_messages m
                JOIN students s ON s.user_id = m.user_id
                WHERE s.id IN (:studentIds)
                  AND m.role = 'USER'
                """, "m.created_at", "s.id", distinctIds, from, to);

        Map<UUID, Integer> promosByStudent = loadStudentCountMap("""
                SELECT student_id AS student_id, COUNT(*) AS cnt
                FROM promo_code_claims
                WHERE student_id IN (:studentIds)
                """, "claimed_at", "student_id", distinctIds, from, to);

        Map<UUID, SocialStatsDto> result = new LinkedHashMap<>(distinctIds.size());
        for (UUID id : distinctIds) {
            result.put(id, new SocialStatsDto(
                    messagesByStudent.getOrDefault(id, 0),
                    aiQuestionsByStudent.getOrDefault(id, 0),
                    promosByStudent.getOrDefault(id, 0)
            ));
        }
        return result;
    }

    public static RankResult computeRank(double targetScore, List<Double> allScores) {
        if (allScores == null || allScores.isEmpty()) {
            return new RankResult(0, 0, 100.0);
        }
        int total = 0;
        int strictlyGreater = 0;
        for (Double score : allScores) {
            if (score == null || !Double.isFinite(score)) {
                continue;
            }
            total++;
            if (Double.isFinite(targetScore) && score > targetScore + SCORE_EPSILON) {
                strictlyGreater++;
            }
        }
        if (total == 0) {
            return new RankResult(0, 0, 100.0);
        }
        int rank = strictlyGreater + 1;
        double percentile = total <= 1 ? 100.0 : round1(rank * 100.0 / total);
        return new RankResult(rank, total, percentile);
    }

    private Map<TaskKey, Instant> loadGlobalFirstBloods(
            Set<UUID> compIds,
            Set<UUID> taskIds,
            Instant from,
            Instant to
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT a.competition_id, a.task_id, MIN(a.submitted_at) AS first_correct_at
                FROM attempts a
                JOIN competitions c ON c.id = a.competition_id
                WHERE a.is_correct = TRUE
                  AND c.status <> 'DRAFT'
                  AND c.test_mode = FALSE
                  AND a.competition_id IN (:competitionIds)
                  AND a.task_id IN (:taskIds)
                """);
        appendTimeRange(sql, "a.submitted_at", from, to);
        sql.append(" GROUP BY a.competition_id, a.task_id");

        var spec = db.sql(sql.toString())
                .param("competitionIds", compIds)
                .param("taskIds", taskIds);
        spec = bindTimeRange(spec, from, to);

        Map<TaskKey, Instant> map = new HashMap<>();
        List<FirstBloodRow> rows = spec.query((rs, rowNum) -> new FirstBloodRow(
                rs.getObject("competition_id", UUID.class),
                rs.getObject("task_id", UUID.class),
                toInstant(rs.getTimestamp("first_correct_at"))
        )).list();
        for (FirstBloodRow row : rows) {
            if (row.competitionId() != null && row.taskId() != null && row.firstCorrectAt() != null) {
                map.put(new TaskKey(row.competitionId(), row.taskId()), row.firstCorrectAt());
            }
        }
        return map;
    }

    private Map<StudentTaskKey, Instant> loadStudentTaskOpens(List<UUID> studentIds, Set<UUID> taskIds) {
        String sql = """
                SELECT student_id, task_id, first_opened_at
                FROM student_task_opens
                WHERE student_id IN (:studentIds)
                  AND task_id IN (:taskIds)
                """;
        List<TaskOpenRow> rows = db.sql(sql)
                .param("studentIds", studentIds)
                .param("taskIds", taskIds)
                .query((rs, rowNum) -> new TaskOpenRow(
                        rs.getObject("student_id", UUID.class),
                        rs.getObject("task_id", UUID.class),
                        toInstant(rs.getTimestamp("first_opened_at"))
                ))
                .list();

        Map<StudentTaskKey, Instant> map = new HashMap<>(rows.size());
        for (TaskOpenRow row : rows) {
            if (row.studentId() != null && row.taskId() != null && row.firstOpenedAt() != null) {
                map.put(new StudentTaskKey(row.studentId(), row.taskId()), row.firstOpenedAt());
            }
        }
        return map;
    }

    private Map<UUID, Integer> loadStudentCountMap(
            String baseSql,
            String timeColumn,
            String groupByColumn,
            List<UUID> studentIds,
            Instant from,
            Instant to
    ) {
        StringBuilder sql = new StringBuilder(baseSql);
        appendTimeRange(sql, timeColumn, from, to);
        sql.append(" GROUP BY ").append(groupByColumn);

        var spec = db.sql(sql.toString()).param("studentIds", studentIds);
        spec = bindTimeRange(spec, from, to);

        List<StudentCountRow> rows = spec.query((rs, rowNum) -> new StudentCountRow(
                rs.getObject("student_id", UUID.class),
                rs.getInt("cnt")
        )).list();

        Map<UUID, Integer> map = new HashMap<>(rows.size());
        for (StudentCountRow row : rows) {
            if (row.studentId() != null) {
                map.put(row.studentId(), Math.max(0, row.count()));
            }
        }
        return map;
    }

    private static int computeLongestStreak(TreeSet<LocalDate> sortedDates) {
        int longest = 0;
        int current = 0;
        LocalDate previous = null;
        for (LocalDate date : sortedDates) {
            if (previous != null && previous.plusDays(1).equals(date)) {
                current++;
            } else {
                current = 1;
            }
            if (current > longest) {
                longest = current;
            }
            previous = date;
        }
        return longest;
    }

    private static List<UUID> distinctNonNullIds(Collection<UUID> studentIds) {
        if (studentIds == null || studentIds.isEmpty()) {
            return List.of();
        }
        return studentIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    private static String normalizeCategory(String category) {
        return (category == null || category.isBlank()) ? DEFAULT_CATEGORY : category.trim();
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

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    private static double round1(double value) {
        if (!Double.isFinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private static ZoneId resolveZone(String timezone) {
        if (timezone == null || timezone.isBlank()) {
            return ZoneId.systemDefault();
        }
        try {
            return ZoneId.of(timezone.trim());
        } catch (RuntimeException ignored) {
            return ZoneId.systemDefault();
        }
    }

    private record TaskKey(UUID competitionId, UUID taskId) {}
    private record StudentTaskKey(UUID studentId, UUID taskId) {}
    private record AttemptRow(UUID studentId, UUID competitionId, UUID taskId, boolean isCorrect, Instant submittedAt, String taskTitle, String taskCategory) {}
    private record FirstBloodRow(UUID competitionId, UUID taskId, Instant firstCorrectAt) {}
    private record TaskOpenRow(UUID studentId, UUID taskId, Instant firstOpenedAt) {}
    private record StudentCountRow(UUID studentId, int count) {}

    private static final class TaskAttemptSeq {
        final String taskTitle;
        final String category;
        int attemptsUntilSolve;
        int wrongBeforeSolve;
        boolean solved;
        Instant firstCorrectAt;

        TaskAttemptSeq(String taskTitle, String category) {
            this.taskTitle = (taskTitle == null || taskTitle.isBlank()) ? "Задание CTF" : taskTitle.trim();
            this.category = category;
        }
    }

    private static final class StudentCtfAcc {
        int totalAttempts;
        int correctAttempts;
        final List<Instant> activityTimestamps = new ArrayList<>();
        final Map<TaskKey, TaskAttemptSeq> sequences = new LinkedHashMap<>();

        CtfStatsDto toDto(
                UUID studentId,
                Map<TaskKey, Instant> globalFirstBloods,
                Map<StudentTaskKey, Instant> taskOpens
        ) {
            int uniqueSolved = 0;
            int sniperSolves = 0;
            int firstBloods = 0;
            FastestSolveDto fastest = null;
            Duration fastestDuration = null;
            StubbornSolveDto mostStubborn = null;
            Map<String, Integer> categoryCounts = new HashMap<>();

            for (var entry : sequences.entrySet()) {
                TaskKey key = entry.getKey();
                TaskAttemptSeq seq = entry.getValue();
                if (!seq.solved) {
                    continue;
                }
                uniqueSolved++;
                categoryCounts.merge(seq.category, 1, Integer::sum);

                if (seq.wrongBeforeSolve == 0) {
                    sniperSolves++;
                }

                Instant globalFirst = globalFirstBloods.get(key);
                if (globalFirst != null && seq.firstCorrectAt.equals(globalFirst)) {
                    firstBloods++;
                }

                Instant openedAt = taskOpens.get(new StudentTaskKey(studentId, key.taskId()));
                if (openedAt != null) {
                    Duration duration = Duration.between(openedAt, seq.firstCorrectAt);
                    if (!duration.isNegative()
                            && duration.compareTo(MIN_SOLVE_DURATION) >= 0
                            && duration.compareTo(MAX_SOLVE_DURATION) <= 0) {
                        if (fastestDuration == null
                                || duration.compareTo(fastestDuration) < 0
                                || (duration.equals(fastestDuration) && seq.taskTitle.compareTo(fastest.taskTitle()) < 0)) {
                            fastestDuration = duration;
                            fastest = new FastestSolveDto(seq.taskTitle, seq.category, duration.getSeconds());
                        }
                    }
                }

                if (seq.attemptsUntilSolve >= 2) {
                    if (mostStubborn == null
                            || seq.attemptsUntilSolve > mostStubborn.attemptsCount()
                            || (seq.attemptsUntilSolve == mostStubborn.attemptsCount()
                            && seq.taskTitle.compareTo(mostStubborn.taskTitle()) < 0)) {
                        mostStubborn = new StubbornSolveDto(seq.taskTitle, seq.category, seq.attemptsUntilSolve);
                    }
                }
            }

            List<CategoryBreakdownDto> categories = categoryCounts.entrySet().stream()
                    .map(e -> new CategoryBreakdownDto(e.getKey(), e.getValue()))
                    .sorted(Comparator.comparingInt(CategoryBreakdownDto::solvedCount).reversed()
                            .thenComparing(CategoryBreakdownDto::category))
                    .toList();

            int wrongAttempts = Math.max(0, totalAttempts - correctAttempts);
            double accuracy = totalAttempts > 0 ? round1(correctAttempts * 100.0 / totalAttempts) : 0.0;
            String topCategory = categories.isEmpty() ? null : categories.get(0).category();

            return new CtfStatsDto(
                    uniqueSolved,
                    totalAttempts,
                    correctAttempts,
                    wrongAttempts,
                    accuracy,
                    sniperSolves,
                    firstBloods,
                    fastest,
                    mostStubborn,
                    topCategory,
                    categories,
                    List.copyOf(activityTimestamps)
            );
        }
    }
}
