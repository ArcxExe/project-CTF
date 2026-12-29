package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentKtScore;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import com.arcx.ctfplatform.tests.service.QuizAttemptSelector;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import org.hibernate.Hibernate;

/**
 * Unified student scoring calculator shared across LeaderboardService, GradebookService,
 * AdminProgressService, and AdminAnalyticsService so all views compute identical
 * CTF, L%, K%, C%, S%, eligibility, and grade values.
 */
public final class StudentScoreCalculator {

    public static final double MAX_LAB_SCORE = 143.0;
    public static final int DEFAULT_CTF_NORM = 40;
    public static final double MAX_CTF_SCORE = DEFAULT_CTF_NORM;

    public static double sanitizeCtfNorm(double ctfNorm) {
        return (Double.isFinite(ctfNorm) && ctfNorm > 0.0) ? ctfNorm : MAX_CTF_SCORE;
    }

    private static final Comparator<Competition> COMPETITION_PRIORITY = Comparator
            .comparing(Competition::getStartDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Competition::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(c -> c.getId() != null ? c.getId().toString() : "");

    private StudentScoreCalculator() {
    }

    public record CompetitionTaskScope(
            Set<UUID> explicitActiveTaskIds,
            Set<UUID> excludedTaskIds,
            UUID activeCompetitionId,
            Set<UUID> activeCompetitionIds,
            boolean denyAll
    ) {
        public static final CompetitionTaskScope UNRESTRICTED =
                new CompetitionTaskScope(Collections.emptySet(), Collections.emptySet(), null, Collections.emptySet(), false);

        public static final CompetitionTaskScope NONE =
                new CompetitionTaskScope(Collections.emptySet(), Collections.emptySet(), null, Collections.emptySet(), true);

        public CompetitionTaskScope(
                Set<UUID> explicitActiveTaskIds,
                Set<UUID> excludedTaskIds,
                UUID activeCompetitionId,
                Set<UUID> activeCompetitionIds
        ) {
            this(explicitActiveTaskIds, excludedTaskIds, activeCompetitionId, activeCompetitionIds, false);
        }

        public CompetitionTaskScope(Set<UUID> explicitActiveTaskIds, Set<UUID> excludedTaskIds) {
            this(explicitActiveTaskIds, excludedTaskIds, null, Collections.emptySet(), false);
        }

        public boolean isTaskIncluded(UUID taskId) {
            if (denyAll) {
                return false;
            }
            if (taskId == null) {
                return true;
            }
            if (!explicitActiveTaskIds.isEmpty()) {
                return explicitActiveTaskIds.contains(taskId);
            }
            return !excludedTaskIds.contains(taskId);
        }

        public boolean isAttemptIncluded(Attempt attempt) {
            if (denyAll || attempt == null) {
                return false;
            }
            if (attempt.getCompetitionId() != null) {
                if (activeCompetitionId != null) {
                    if (!activeCompetitionId.equals(attempt.getCompetitionId())) {
                        return false;
                    }
                } else if (activeCompetitionIds == null || !activeCompetitionIds.contains(attempt.getCompetitionId())) {
                    return false;
                }
            }
            return isTaskIncluded(attempt.getTaskId());
        }
    }

    public record CtfScoreResult(
            int ctfScore,
            int solvedCount,
            double ctfCoeff,
            double cPercent,
            int rawCtfScore
    ) {
        public static final CtfScoreResult ZERO = new CtfScoreResult(0, 0, 0.0, 0.0, 0);

        public CtfScoreResult(int ctfScore, int solvedCount, double ctfCoeff, double cPercent) {
            this(ctfScore, solvedCount, ctfCoeff, cPercent, ctfScore);
        }
    }

    public record StudentMetrics(
            double totalLab,
            boolean isEligible,
            double lPercent,
            KtScoreCalculator.StudentKtResult ktResult,
            double totalPoints,
            int ctfScore,
            int solvedCount,
            double ctfCoeff,
            double cPercent,
            double sScore,
            Integer recommendedGrade,
            int numericGrade,
            int cumulativeGrade
    ) {
        public StudentMetrics(
                double totalLab,
                boolean isEligible,
                double lPercent,
                KtScoreCalculator.StudentKtResult ktResult,
                double totalPoints,
                int ctfScore,
                int solvedCount,
                double ctfCoeff,
                double cPercent,
                double sScore,
                Integer recommendedGrade,
                int numericGrade
        ) {
            this(
                    totalLab, isEligible, lPercent, ktResult, totalPoints,
                    ctfScore, solvedCount, ctfCoeff, cPercent, sScore,
                    recommendedGrade, numericGrade, numericGrade
            );
        }
    }

    public static Competition selectActiveRatedCompetition(List<Competition> competitions, Instant now) {
        if (competitions == null || competitions.isEmpty()) {
            return null;
        }
        List<Competition> rated = competitions.stream()
                .filter(Objects::nonNull)
                .filter(c -> !c.isTestMode())
                .toList();
        return selectActiveCompetition(rated, now);
    }

    public static Competition selectActiveCompetition(List<Competition> competitions, Instant now) {
        if (competitions == null || competitions.isEmpty()) {
            return null;
        }
        Instant refTime = now != null ? now : Instant.now();
        return competitions.stream()
                .filter(Objects::nonNull)
                .filter(c -> c.getStatus() == CompetitionStatus.ACTIVE)
                .filter(c -> isWithinTimeWindow(c, refTime))
                .sorted(COMPETITION_PRIORITY)
                .findFirst()
                .or(() -> competitions.stream()
                        .filter(Objects::nonNull)
                        .filter(c -> c.getStatus() == null)
                        .filter(c -> isWithinTimeWindow(c, refTime))
                        .sorted(COMPETITION_PRIORITY)
                        .findFirst())
                .orElse(null);
    }

    private static boolean isWithinTimeWindow(Competition c, Instant refTime) {
        return (c.getStartDate() == null || !refTime.isBefore(c.getStartDate()))
                && (c.getEndDate() == null || !refTime.isAfter(c.getEndDate()));
    }

    public static CompetitionTaskScope buildTaskScope(
            Competition activeComp,
            Collection<Competition> allCompetitions,
            Collection<Test> allTests
    ) {
        Set<UUID> explicitActiveTaskIds = new HashSet<>();
        Set<UUID> activeRatedTaskIds = new HashSet<>();
        Set<UUID> nonActiveCompTaskIds = new HashSet<>();
        UUID activeCompetitionId = activeComp != null ? activeComp.getId() : null;
        Set<UUID> activeCompetitionIds = new HashSet<>();
        if (activeCompetitionId != null) {
            activeCompetitionIds.add(activeCompetitionId);
        }

        if (activeComp != null) {
            for (CtfTask task : safeCompetitionTasks(activeComp)) {
                if (task != null && task.getId() != null && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                    explicitActiveTaskIds.add(task.getId());
                    activeRatedTaskIds.add(task.getId());
                }
            }
        }

        if (allCompetitions != null) {
            for (Competition comp : allCompetitions) {
                if (comp == null) {
                    continue;
                }
                boolean isSelectedActive = activeComp != null
                        && (comp == activeComp
                        || (activeComp.getId() != null && activeComp.getId().equals(comp.getId())));
                if (isSelectedActive) {
                    continue;
                }
                if (activeComp == null && comp.getStatus() == CompetitionStatus.ACTIVE
                        && !comp.isTestMode() && comp.getId() != null) {
                    activeCompetitionIds.add(comp.getId());
                }
                for (CtfTask task : safeCompetitionTasks(comp)) {
                    if (task != null && task.getId() != null) {
                        if (activeComp == null && comp.getStatus() == CompetitionStatus.ACTIVE
                                && !comp.isTestMode()
                                && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                            activeRatedTaskIds.add(task.getId());
                        } else {
                            nonActiveCompTaskIds.add(task.getId());
                        }
                    }
                }
            }
        }

        Set<UUID> excludedTaskIds = new HashSet<>(nonActiveCompTaskIds);
        excludedTaskIds.removeAll(activeRatedTaskIds);

        if (allTests != null) {
            for (Test test : allTests) {
                if (test == null) {
                    continue;
                }
                for (CtfTask task : safeTestTasks(test)) {
                    if (task != null && task.getId() != null && !activeRatedTaskIds.contains(task.getId())) {
                        excludedTaskIds.add(task.getId());
                    }
                }
            }
        }

        return new CompetitionTaskScope(
                Collections.unmodifiableSet(explicitActiveTaskIds),
                Collections.unmodifiableSet(excludedTaskIds),
                activeCompetitionId,
                Collections.unmodifiableSet(activeCompetitionIds)
        );
    }

    public static CompetitionTaskScope buildTaskScope(
            Competition activeComp,
            Collection<Competition> allCompetitions,
            Collection<Test> allTests,
            List<Object[]> competitionTaskPoolRows,
            List<Object[]> testTaskIdRows
    ) {
        boolean hasEmptyCompRows = competitionTaskPoolRows == null || competitionTaskPoolRows.isEmpty();
        boolean hasEmptyTestRows = testTaskIdRows == null || testTaskIdRows.isEmpty();

        if (hasEmptyCompRows && hasInitializedCompetitionTasks(activeComp, allCompetitions)) {
            return buildTaskScope(activeComp, allCompetitions, allTests);
        }
        if (hasEmptyTestRows && hasInitializedTestTasks(allTests)) {
            return buildTaskScope(activeComp, allCompetitions, allTests);
        }

        record TaskPoolEntry(UUID taskId, String pool) {}

        Map<UUID, List<TaskPoolEntry>> tasksByCompetitionId = new HashMap<>();
        if (competitionTaskPoolRows != null) {
            for (Object[] row : competitionTaskPoolRows) {
                if (row == null || row.length < 2) {
                    continue;
                }
                UUID compId = toUuid(row[0]);
                UUID taskId = toUuid(row[1]);
                if (compId == null || taskId == null) {
                    continue;
                }
                String pool = row.length >= 3 && row[2] != null ? row[2].toString() : "MAIN";
                tasksByCompetitionId.computeIfAbsent(compId, k -> new ArrayList<>())
                        .add(new TaskPoolEntry(taskId, pool));
            }
        }

        Map<UUID, List<UUID>> taskIdsByTestId = new HashMap<>();
        if (testTaskIdRows != null) {
            for (Object[] row : testTaskIdRows) {
                if (row == null || row.length < 2) {
                    continue;
                }
                UUID testId = toUuid(row[0]);
                UUID taskId = toUuid(row[1]);
                if (testId == null || taskId == null) {
                    continue;
                }
                taskIdsByTestId.computeIfAbsent(testId, k -> new ArrayList<>()).add(taskId);
            }
        }

        Set<UUID> explicitActiveTaskIds = new HashSet<>();
        Set<UUID> activeRatedTaskIds = new HashSet<>();
        Set<UUID> nonActiveCompTaskIds = new HashSet<>();
        UUID activeCompetitionId = activeComp != null ? activeComp.getId() : null;
        Set<UUID> activeCompetitionIds = new HashSet<>();
        if (activeCompetitionId != null) {
            activeCompetitionIds.add(activeCompetitionId);
            for (TaskPoolEntry entry : tasksByCompetitionId.getOrDefault(activeCompetitionId, Collections.emptyList())) {
                if (!"RESERVE".equalsIgnoreCase(entry.pool())) {
                    explicitActiveTaskIds.add(entry.taskId());
                    activeRatedTaskIds.add(entry.taskId());
                }
            }
        }

        if (allCompetitions != null) {
            for (Competition comp : allCompetitions) {
                if (comp == null) {
                    continue;
                }
                boolean isSelectedActive = activeComp != null
                        && (comp == activeComp
                        || (activeComp.getId() != null && activeComp.getId().equals(comp.getId())));
                if (isSelectedActive || comp.getId() == null) {
                    continue;
                }
                if (activeComp == null && comp.getStatus() == CompetitionStatus.ACTIVE && !comp.isTestMode()) {
                    activeCompetitionIds.add(comp.getId());
                }
                for (TaskPoolEntry entry : tasksByCompetitionId.getOrDefault(comp.getId(), Collections.emptyList())) {
                    if (activeComp == null && comp.getStatus() == CompetitionStatus.ACTIVE
                            && !comp.isTestMode()
                            && !"RESERVE".equalsIgnoreCase(entry.pool())) {
                        activeRatedTaskIds.add(entry.taskId());
                    } else {
                        nonActiveCompTaskIds.add(entry.taskId());
                    }
                }
            }
        }

        Set<UUID> excludedTaskIds = new HashSet<>(nonActiveCompTaskIds);
        excludedTaskIds.removeAll(activeRatedTaskIds);

        if (allTests != null) {
            for (Test test : allTests) {
                if (test == null || test.getId() == null) {
                    continue;
                }
                for (UUID taskId : taskIdsByTestId.getOrDefault(test.getId(), Collections.emptyList())) {
                    if (!activeRatedTaskIds.contains(taskId)) {
                        excludedTaskIds.add(taskId);
                    }
                }
            }
        }

        return new CompetitionTaskScope(
                Collections.unmodifiableSet(explicitActiveTaskIds),
                Collections.unmodifiableSet(excludedTaskIds),
                activeCompetitionId,
                Collections.unmodifiableSet(activeCompetitionIds)
        );
    }

    public static CompetitionTaskScope buildMultiCompetitionTaskScope(
            Collection<Competition> accessibleRatedCompetitions,
            Collection<Competition> allCompetitions,
            Collection<Test> allTests,
            List<Object[]> competitionTaskPoolRows,
            List<Object[]> testTaskIdRows
    ) {
        if (allCompetitions == null || allCompetitions.isEmpty()) {
            return buildTaskScope(null, Collections.emptyList(), allTests, competitionTaskPoolRows, testTaskIdRows);
        }
        if (accessibleRatedCompetitions == null || accessibleRatedCompetitions.isEmpty()) {
            return CompetitionTaskScope.NONE;
        }

        record TaskPoolEntry(UUID taskId, String pool) {}
        boolean useCompRows = competitionTaskPoolRows != null && !competitionTaskPoolRows.isEmpty();
        Map<UUID, List<TaskPoolEntry>> tasksByCompetitionId = new HashMap<>();
        if (useCompRows) {
            for (Object[] row : competitionTaskPoolRows) {
                if (row == null || row.length < 2) {
                    continue;
                }
                UUID compId = toUuid(row[0]);
                UUID taskId = toUuid(row[1]);
                if (compId == null || taskId == null) {
                    continue;
                }
                String pool = row.length >= 3 && row[2] != null ? row[2].toString() : "MAIN";
                tasksByCompetitionId.computeIfAbsent(compId, k -> new ArrayList<>())
                        .add(new TaskPoolEntry(taskId, pool));
            }
        }

        boolean useTestRows = testTaskIdRows != null && !testTaskIdRows.isEmpty();
        Map<UUID, List<UUID>> taskIdsByTestId = new HashMap<>();
        if (useTestRows) {
            for (Object[] row : testTaskIdRows) {
                if (row == null || row.length < 2) {
                    continue;
                }
                UUID testId = toUuid(row[0]);
                UUID taskId = toUuid(row[1]);
                if (testId == null || taskId == null) {
                    continue;
                }
                taskIdsByTestId.computeIfAbsent(testId, k -> new ArrayList<>()).add(taskId);
            }
        }

        Set<UUID> explicitActiveTaskIds = new HashSet<>();
        Set<UUID> activeCompetitionIds = new HashSet<>();
        for (Competition comp : accessibleRatedCompetitions) {
            if (comp == null || comp.getId() == null) {
                continue;
            }
            activeCompetitionIds.add(comp.getId());
            if (useCompRows) {
                for (TaskPoolEntry entry : tasksByCompetitionId.getOrDefault(comp.getId(), Collections.emptyList())) {
                    if (!"RESERVE".equalsIgnoreCase(entry.pool())) {
                        explicitActiveTaskIds.add(entry.taskId());
                    }
                }
            } else {
                for (CtfTask task : safeCompetitionTasks(comp)) {
                    if (task != null && task.getId() != null && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                        explicitActiveTaskIds.add(task.getId());
                    }
                }
            }
        }

        Set<UUID> excludedTaskIds = new HashSet<>();
        for (Competition comp : allCompetitions) {
            if (comp == null || comp.getId() == null || activeCompetitionIds.contains(comp.getId())) {
                continue;
            }
            if (useCompRows) {
                for (TaskPoolEntry entry : tasksByCompetitionId.getOrDefault(comp.getId(), Collections.emptyList())) {
                    excludedTaskIds.add(entry.taskId());
                }
            } else {
                for (CtfTask task : safeCompetitionTasks(comp)) {
                    if (task != null && task.getId() != null) {
                        excludedTaskIds.add(task.getId());
                    }
                }
            }
        }
        if (allTests != null) {
            for (Test test : allTests) {
                if (test == null || test.getId() == null) {
                    continue;
                }
                if (useTestRows) {
                    excludedTaskIds.addAll(taskIdsByTestId.getOrDefault(test.getId(), Collections.emptyList()));
                } else {
                    for (CtfTask task : safeTestTasks(test)) {
                        if (task != null && task.getId() != null) {
                            excludedTaskIds.add(task.getId());
                        }
                    }
                }
            }
        }
        excludedTaskIds.removeAll(explicitActiveTaskIds);

        UUID singleCompId = activeCompetitionIds.size() == 1 ? activeCompetitionIds.iterator().next() : null;
        return new CompetitionTaskScope(
                Collections.unmodifiableSet(explicitActiveTaskIds),
                Collections.unmodifiableSet(excludedTaskIds),
                singleCompId,
                Collections.unmodifiableSet(activeCompetitionIds),
                false
        );
    }

    private static boolean hasInitializedCompetitionTasks(Competition activeComp, Collection<Competition> allCompetitions) {
        if (activeComp != null && Hibernate.isInitialized(activeComp.getTasks())
                && activeComp.getTasks() != null && !activeComp.getTasks().isEmpty()) {
            return true;
        }
        if (allCompetitions != null) {
            for (Competition comp : allCompetitions) {
                if (comp != null && Hibernate.isInitialized(comp.getTasks())
                        && comp.getTasks() != null && !comp.getTasks().isEmpty()) {
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean hasInitializedTestTasks(Collection<Test> allTests) {
        if (allTests != null) {
            for (Test test : allTests) {
                if (test != null && Hibernate.isInitialized(test.getTasks())
                        && test.getTasks() != null && !test.getTasks().isEmpty()) {
                    return true;
                }
            }
        }
        return false;
    }

    private static UUID toUuid(Object value) {
        if (value instanceof UUID uuid) {
            return uuid;
        }
        if (value instanceof String str && !str.isBlank()) {
            try {
                return UUID.fromString(str.trim());
            } catch (IllegalArgumentException ignored) {
                return null;
            }
        }
        return null;
    }

    private static Collection<CtfTask> safeCompetitionTasks(Competition competition) {
        try {
            Set<CtfTask> tasks = competition.getTasks();
            return tasks != null ? tasks : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static Collection<CtfTask> safeTestTasks(Test test) {
        try {
            Collection<CtfTask> tasks = test.getTasks();
            return tasks != null ? tasks : Collections.emptyList();
        } catch (RuntimeException ignored) {
            return Collections.emptyList();
        }
    }

    public static List<Attempt> filterRelevantAttempts(
            List<Attempt> attempts,
            CompetitionTaskScope taskScope
    ) {
        if (attempts == null || attempts.isEmpty()) {
            return Collections.emptyList();
        }
        CompetitionTaskScope scope = taskScope != null ? taskScope : CompetitionTaskScope.UNRESTRICTED;
        return attempts.stream()
                .filter(Objects::nonNull)
                .filter(scope::isAttemptIncluded)
                .toList();
    }

    public static List<ScoreAdjustment> filterRelevantAdjustments(
            List<ScoreAdjustment> adjustments,
            Competition activeComp
    ) {
        if (adjustments == null || adjustments.isEmpty()) {
            return Collections.emptyList();
        }
        UUID activeCompId = activeComp != null ? activeComp.getId() : null;
        return adjustments.stream()
                .filter(Objects::nonNull)
                .filter(a -> a.getCompetitionId() == null
                        || (activeCompId != null && activeCompId.equals(a.getCompetitionId())))
                .toList();
    }

    public static List<ScoreAdjustment> filterRelevantAdjustments(
            List<ScoreAdjustment> adjustments,
            Set<UUID> allowedCompetitionIds
    ) {
        if (adjustments == null || adjustments.isEmpty()) {
            return Collections.emptyList();
        }
        return adjustments.stream()
                .filter(Objects::nonNull)
                .filter(a -> a.getCompetitionId() == null
                        || (allowedCompetitionIds != null && allowedCompetitionIds.contains(a.getCompetitionId())))
                .toList();
    }

    public static CtfScoreResult calculateCtfScore(
            Student student,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            Competition activeComp,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments
    ) {
        CompetitionTaskScope scope = buildTaskScope(
                activeComp,
                activeComp != null ? List.of(activeComp) : Collections.emptyList(),
                testMap != null ? testMap.values() : Collections.emptyList()
        );
        return calculateCtfScore(student, attempts, quizzes, testMap, activeComp, scope, claims, adjustments);
    }

    public static CtfScoreResult calculateCtfScore(
            Student student,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            Competition activeComp,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments
    ) {
        return calculateCtfScore(
                student,
                attempts,
                quizzes,
                testMap,
                activeComp,
                taskScope,
                claims,
                adjustments,
                MAX_CTF_SCORE
        );
    }

    public static CtfScoreResult calculateCtfScore(
            Student student,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            Competition activeComp,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            double ctfNorm
    ) {
        if (student != null && student.getStatus() == StudentStatus.DISQUALIFIED) {
            return CtfScoreResult.ZERO;
        }

        List<Attempt> scopedAttempts = filterRelevantAttempts(attempts, taskScope);
        List<Attempt> correctAttempts = scopedAttempts.stream().filter(Attempt::isCorrect).toList();

        int rawCtfScore = 0;
        int solvedCount = 0;
        Map<UUID, Integer> bestScoreByTaskId = new HashMap<>();
        for (Attempt a : correctAttempts) {
            int pts = a.getScoreAwarded() == null ? 0 : Math.max(0, a.getScoreAwarded());
            if (a.getTaskId() == null) {
                rawCtfScore += pts;
                solvedCount++;
            } else {
                bestScoreByTaskId.merge(a.getTaskId(), pts, Math::max);
            }
        }
        for (int pts : bestScoreByTaskId.values()) {
            rawCtfScore += pts;
        }
        solvedCount += bestScoreByTaskId.size();

        if (activeComp != null && activeComp.isSumTestPoints() && quizzes != null) {
            Map<UUID, QuizAttempt> latestByQuizId = QuizAttemptSelector.latestCompletedByQuizId(quizzes);
            for (QuizAttempt qa : latestByQuizId.values()) {
                Test t = testMap != null ? testMap.get(qa.getQuizId()) : null;
                boolean includeQuiz = t != null
                        && !t.isControlPoint()
                        && ((activeComp.getId() != null && activeComp.getId().equals(t.getCompetitionId()))
                                || t.getCompetitionId() == null);
                if (includeQuiz) {
                    rawCtfScore += Math.max(0, (int) Math.round(qa.getScore() != null ? qa.getScore() : 0.0));
                }
            }
            for (QuizAttempt qa : quizzes) {
                if (qa != null && qa.getQuizId() == null && qa.getStatus() == QuizAttemptStatus.COMPLETED && qa.getScore() != null) {
                    Test t = testMap != null ? testMap.get(null) : null;
                    boolean includeQuiz = t != null
                            && !t.isControlPoint()
                            && ((activeComp.getId() != null && activeComp.getId().equals(t.getCompetitionId()))
                                    || t.getCompetitionId() == null);
                    if (includeQuiz) {
                        rawCtfScore += Math.max(0, (int) Math.round(qa.getScore()));
                    }
                }
            }
        }

        int additions = 0;
        int subtractions = 0;
        double multiplier = 1.0;
        if (claims != null) {
            for (PromoCodeClaim claim : claims) {
                PromoCode promo = claim != null ? claim.getPromoCode() : null;
                if (promo != null && promo.getModifierType() != null) {
                    int val = promo.getValue() != null ? promo.getValue().intValue() : 0;
                    switch (promo.getModifierType()) {
                        case FIXED_ADD -> additions += val;
                        case FIXED_SUB -> subtractions += val;
                        case DOUBLE_COEFF, TEMP_MULTIPLIER -> {
                            int coeff = val > 0 ? val : 2;
                            multiplier *= coeff;
                        }
                        default -> {
                            // New promo types (ADD_CTF, SUB_CTF, ADD_LAB, SUB_LAB, ADD_KT, SUB_KT, EXAM_GRADE)
                            // are applied directly on claim/target selection and must not be recalculated here.
                        }
                    }
                }
            }
        }

        int baseScore = (int) Math.round((rawCtfScore + additions) * multiplier) - subtractions;
        if (baseScore < 0) {
            baseScore = 0;
        }

        List<ScoreAdjustment> scopedAdjustments = filterRelevantAdjustments(adjustments, activeComp);
        int adjustmentsSum = scopedAdjustments.stream()
                .mapToInt(a -> a.getPoints() != null ? a.getPoints() : 0)
                .sum();
        int actualBalance = baseScore + adjustmentsSum;
        int ctfScore = Math.max(0, actualBalance);

        double effectiveNorm = sanitizeCtfNorm(ctfNorm);
        double ctfCoeff = roundToTwoDecimals(Math.max(0.0, Math.min(ctfScore / effectiveNorm, 1.0)));
        double cPercent = roundToTwoDecimals(Math.max(0.0, Math.min((ctfScore / effectiveNorm) * 100.0, 100.0)));
        return new CtfScoreResult(ctfScore, solvedCount, ctfCoeff, cPercent, actualBalance);
    }

    public static CtfScoreResult calculateSummedCtfScore(
            Student student,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            Collection<Competition> studentCompetitions,
            AudienceScope.StudentAudience studentAudience,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            double ctfNorm
    ) {
        if (student != null && student.getStatus() == StudentStatus.DISQUALIFIED) {
            return CtfScoreResult.ZERO;
        }

        List<Attempt> scopedAttempts = filterRelevantAttempts(attempts, taskScope);
        List<Attempt> correctAttempts = scopedAttempts.stream().filter(Attempt::isCorrect).toList();

        record CompTaskKey(UUID compId, UUID taskId) {}
        int rawCtfScore = 0;
        int solvedCount = 0;
        Map<CompTaskKey, Integer> bestScoreByCompTask = new HashMap<>();
        for (Attempt a : correctAttempts) {
            int pts = a.getScoreAwarded() == null ? 0 : Math.max(0, a.getScoreAwarded());
            if (a.getTaskId() == null) {
                rawCtfScore += pts;
                solvedCount++;
            } else {
                bestScoreByCompTask.merge(new CompTaskKey(a.getCompetitionId(), a.getTaskId()), pts, Math::max);
            }
        }
        for (int pts : bestScoreByCompTask.values()) {
            rawCtfScore += pts;
        }
        solvedCount += bestScoreByCompTask.size();

        Set<UUID> studentCompIds = new HashSet<>();
        Set<UUID> sumTestCompIds = new HashSet<>();
        boolean anySumTestEnabled = false;
        if (studentCompetitions != null) {
            for (Competition comp : studentCompetitions) {
                if (comp != null && comp.getId() != null) {
                    studentCompIds.add(comp.getId());
                    if (comp.isSumTestPoints()) {
                        sumTestCompIds.add(comp.getId());
                        anySumTestEnabled = true;
                    }
                }
            }
        }

        if (anySumTestEnabled && quizzes != null) {
            Map<UUID, QuizAttempt> latestByQuizId = QuizAttemptSelector.latestCompletedByQuizId(quizzes);
            for (QuizAttempt qa : latestByQuizId.values()) {
                Test t = testMap != null ? testMap.get(qa.getQuizId()) : null;
                boolean includeQuiz = t != null
                        && !t.isControlPoint()
                        && AudienceScope.isTestVisibleToStudent(t, studentAudience)
                        && ((t.getCompetitionId() != null && sumTestCompIds.contains(t.getCompetitionId()))
                                || t.getCompetitionId() == null);
                if (includeQuiz) {
                    rawCtfScore += Math.max(0, (int) Math.round(qa.getScore() != null ? qa.getScore() : 0.0));
                }
            }
            for (QuizAttempt qa : quizzes) {
                if (qa != null && qa.getQuizId() == null && qa.getStatus() == QuizAttemptStatus.COMPLETED && qa.getScore() != null) {
                    Test t = testMap != null ? testMap.get(null) : null;
                    boolean includeQuiz = t != null
                            && !t.isControlPoint()
                            && AudienceScope.isTestVisibleToStudent(t, studentAudience)
                            && ((t.getCompetitionId() != null && sumTestCompIds.contains(t.getCompetitionId()))
                                    || t.getCompetitionId() == null);
                    if (includeQuiz) {
                        rawCtfScore += Math.max(0, (int) Math.round(qa.getScore()));
                    }
                }
            }
        }

        int additions = 0;
        int subtractions = 0;
        double multiplier = 1.0;
        if (claims != null) {
            for (PromoCodeClaim claim : claims) {
                PromoCode promo = claim != null ? claim.getPromoCode() : null;
                if (promo != null && promo.getModifierType() != null) {
                    int val = promo.getValue() != null ? promo.getValue().intValue() : 0;
                    switch (promo.getModifierType()) {
                        case FIXED_ADD -> additions += val;
                        case FIXED_SUB -> subtractions += val;
                        case DOUBLE_COEFF, TEMP_MULTIPLIER -> {
                            int coeff = val > 0 ? val : 2;
                            multiplier *= coeff;
                        }
                        default -> {
                            // New promo types (ADD_CTF, SUB_CTF, ADD_LAB, SUB_LAB, ADD_KT, SUB_KT, EXAM_GRADE)
                            // are applied directly on claim/target selection and must not be recalculated here.
                        }
                    }
                }
            }
        }

        int baseScore = (int) Math.round((rawCtfScore + additions) * multiplier) - subtractions;
        if (baseScore < 0) {
            baseScore = 0;
        }

        List<ScoreAdjustment> scopedAdjustments = filterRelevantAdjustments(adjustments, studentCompIds);
        int adjustmentsSum = scopedAdjustments.stream()
                .mapToInt(a -> a.getPoints() != null ? a.getPoints() : 0)
                .sum();
        int actualBalance = baseScore + adjustmentsSum;
        int ctfScore = Math.max(0, actualBalance);

        double effectiveNorm = sanitizeCtfNorm(ctfNorm);
        double ctfCoeff = roundToTwoDecimals(Math.max(0.0, Math.min(ctfScore / effectiveNorm, 1.0)));
        double cPercent = roundToTwoDecimals(Math.max(0.0, Math.min((ctfScore / effectiveNorm) * 100.0, 100.0)));
        return new CtfScoreResult(ctfScore, solvedCount, ctfCoeff, cPercent, actualBalance);
    }

    public static StudentMetrics calculateMetrics(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Competition activeComp,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales
    ) {
        CompetitionTaskScope scope = buildTaskScope(
                activeComp,
                activeComp != null ? List.of(activeComp) : Collections.emptyList(),
                testMap != null ? testMap.values() : Collections.emptyList()
        );
        return calculateMetrics(
                student,
                rawLabScore,
                labEligible,
                attempts,
                quizzes,
                testMap,
                ktMaxProfile,
                activeComp,
                scope,
                claims,
                adjustments,
                studentFlowId,
                gradingService,
                preloadedScales
        );
    }

    public static StudentMetrics calculateMetrics(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Competition activeComp,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales
    ) {
        return calculateMetrics(
                student,
                rawLabScore,
                labEligible,
                attempts,
                quizzes,
                testMap,
                ktMaxProfile,
                activeComp,
                taskScope,
                claims,
                adjustments,
                studentFlowId,
                gradingService,
                preloadedScales,
                MAX_CTF_SCORE
        );
    }

    public static StudentMetrics calculateMetrics(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Competition activeComp,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales,
            double ctfNorm
    ) {
        if (student != null && student.getStatus() == StudentStatus.DISQUALIFIED) {
            return new StudentMetrics(
                    0.0,
                    false,
                    0.0,
                    new KtScoreCalculator.StudentKtResult(0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
                    0.0,
                    0,
                    0,
                    0.0,
                    0.0,
                    0.0,
                    2,
                    2,
                    2
            );
        }

        CtfScoreResult ctfResult = calculateCtfScore(
                student, attempts, quizzes, testMap, activeComp, taskScope, claims, adjustments, ctfNorm
        );

        return buildStudentMetricsResult(
                student, rawLabScore, labEligible, quizzes, testMap, ktMaxProfile,
                ctfResult, studentFlowId, gradingService, preloadedScales,
                MAX_LAB_SCORE, GroupCurriculum.DEFAULT, Collections.emptyMap()
        );
    }

    public static StudentMetrics calculateSummedMetrics(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Collection<Competition> studentCompetitions,
            AudienceScope.StudentAudience studentAudience,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales,
            double ctfNorm
    ) {
        return calculateSummedMetrics(
                student, rawLabScore, labEligible, attempts, quizzes, testMap, ktMaxProfile,
                studentCompetitions, studentAudience, taskScope, claims, adjustments,
                studentFlowId, gradingService, preloadedScales, ctfNorm,
                MAX_LAB_SCORE, GroupCurriculum.DEFAULT, Collections.emptyMap()
        );
    }

    public static StudentMetrics calculateSummedMetrics(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Collection<Competition> studentCompetitions,
            AudienceScope.StudentAudience studentAudience,
            CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales,
            double ctfNorm,
            double maxLabScore,
            GroupCurriculum curriculum,
            Map<Integer, StudentKtScore> extraKtScores
    ) {
        if (student != null && student.getStatus() == StudentStatus.DISQUALIFIED) {
            return disqualifiedMetrics();
        }
        CtfScoreResult ctfResult = calculateSummedCtfScore(
                student, attempts, quizzes, testMap, studentCompetitions, studentAudience,
                taskScope, claims, adjustments, ctfNorm
        );
        return buildStudentMetricsResult(
                student, rawLabScore, labEligible, quizzes, testMap, ktMaxProfile,
                ctfResult, studentFlowId, gradingService, preloadedScales,
                maxLabScore, curriculum, extraKtScores
        );
    }

    private static StudentMetrics disqualifiedMetrics() {
        return new StudentMetrics(
                0.0,
                false,
                0.0,
                new KtScoreCalculator.StudentKtResult(0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
                0.0,
                0,
                0,
                0.0,
                0.0,
                0.0,
                2,
                2,
                2
        );
    }

    private static StudentMetrics buildStudentMetricsResult(
            Student student,
            double rawLabScore,
            boolean labEligible,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            CtfScoreResult ctfResult,
            UUID studentFlowId,
            GradingService gradingService,
            Optional<List<GradingScale>> preloadedScales,
            double maxLabScore,
            GroupCurriculum curriculum,
            Map<Integer, StudentKtScore> extraKtScores
    ) {
        double effectiveMaxLabScore = (Double.isFinite(maxLabScore) && maxLabScore > 0.0) ? maxLabScore : MAX_LAB_SCORE;
        double totalLab = roundToTwoDecimals(Math.max(0.0, Math.min(rawLabScore, effectiveMaxLabScore)));
        double lPercent = roundToTwoDecimals(Math.max(0.0, Math.min((totalLab / effectiveMaxLabScore) * 100.0, 100.0)));

        KtScoreCalculator.StudentKtResult ktResult = KtScoreCalculator.computeStudentKt(
                student, quizzes, testMap, ktMaxProfile, curriculum, extraKtScores
        );
        double totalPoints = roundToTwoDecimals(totalLab + ktResult.totalKt());

        double sScore = roundToTwoDecimals(
                0.50 * lPercent + 0.25 * ktResult.kPercent() + 0.25 * ctfResult.cPercent()
        );

        Integer baseGrade = null;
        if (labEligible && gradingService != null) {
            if (preloadedScales != null && preloadedScales.isPresent()) {
                baseGrade = gradingService.calculateGrade(
                        sScore, lPercent, ktResult.kPercent(), studentFlowId, preloadedScales.get()
                );
            } else {
                baseGrade = studentFlowId != null
                        ? gradingService.calculateGrade(sScore, lPercent, ktResult.kPercent(), studentFlowId)
                        : gradingService.calculateGrade(sScore, lPercent, ktResult.kPercent());
            }
        }
        int cumulativeGrade = baseGrade != null ? baseGrade : 2;

        Integer recommendedGrade;
        int numericGrade;
        if (student != null && student.getExamScore() != null) {
            Integer mappedExam = gradingService != null
                    ? gradingService.mapExamScoreToGrade(student.getExamScore())
                    : null;
            int examGrade = (mappedExam != null && mappedExam >= 2 && mappedExam <= 5)
                    ? mappedExam
                    : mapExamScoreFallback(student.getExamScore());
            int finalGrade = Math.max(cumulativeGrade, examGrade);
            recommendedGrade = finalGrade;
            numericGrade = finalGrade;
        } else {
            recommendedGrade = baseGrade;
            numericGrade = cumulativeGrade;
        }

        return new StudentMetrics(
                totalLab,
                labEligible,
                lPercent,
                ktResult,
                totalPoints,
                ctfResult.ctfScore(),
                ctfResult.solvedCount(),
                ctfResult.ctfCoeff(),
                ctfResult.cPercent(),
                sScore,
                recommendedGrade,
                numericGrade,
                cumulativeGrade
        );
    }

    public static int mapExamScoreFallback(int examScore) {
        return Math.max(2, Math.min(5, examScore));
    }

    public static double roundToTwoDecimals(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
