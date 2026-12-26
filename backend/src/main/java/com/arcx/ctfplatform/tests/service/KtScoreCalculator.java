package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public final class KtScoreCalculator {

    public static final double DEFAULT_MANUAL_KT_MAX = 25.0;
    public static final double DEFAULT_TOTAL_KT_MAX = 100.0;
    public static final double MAX_MANUAL_KT_SCORE = 100.0;

    private KtScoreCalculator() {
    }

    public record KtMaxProfile(
            double kt1Max,
            double kt2Max,
            double kt3Max,
            double kt4Max,
            double totalKtMax,
            Map<UUID, Double> unslottedMaxByTestId
    ) {
    }

    public record StudentKtResult(
            double kt1,
            double kt2,
            double kt3,
            double kt4,
            double totalKt,
            double kPercent
    ) {
    }

    public static Map<UUID, Integer> computeQuestionMaxScores(Collection<QuizQuestion> questions) {
        if (questions == null || questions.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, Integer> result = new HashMap<>();
        for (QuizQuestion q : questions) {
            if (q == null || q.getTestId() == null) {
                continue;
            }
            int pts = q.getPoints() != null ? Math.max(0, q.getPoints()) : 0;
            result.merge(q.getTestId(), pts, Integer::sum);
        }
        return result;
    }

    public static Map<UUID, Integer> computeQuestionCounts(Collection<QuizQuestion> questions) {
        if (questions == null || questions.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, Integer> result = new HashMap<>();
        for (QuizQuestion q : questions) {
            if (q == null || q.getTestId() == null) {
                continue;
            }
            result.merge(q.getTestId(), 1, Integer::sum);
        }
        return result;
    }

    public static Map<Optional<UUID>, KtMaxProfile> computeMaxProfilesByFlow(
            List<Student> students,
            Map<UUID, AcademicGroup> groupMap,
            List<Test> allTests,
            List<QuizAttempt> allQuizAttempts,
            Map<UUID, Integer> questionPointsByTestId
    ) {
        List<Student> safeStudents = students != null ? students : Collections.emptyList();
        Map<UUID, AcademicGroup> safeGroups = groupMap != null ? groupMap : Collections.emptyMap();
        Map<Optional<UUID>, List<Student>> byFlow = new HashMap<>();
        for (Student s : safeStudents) {
            if (s == null) {
                continue;
            }
            AcademicGroup g = s.getGroupId() != null ? safeGroups.get(s.getGroupId()) : s.getAcademicGroup();
            UUID flowId = g != null ? g.getStreamId() : null;
            byFlow.computeIfAbsent(Optional.ofNullable(flowId), k -> new ArrayList<>()).add(s);
        }
        Map<Optional<UUID>, KtMaxProfile> profiles = new HashMap<>();
        for (Map.Entry<Optional<UUID>, List<Student>> entry : byFlow.entrySet()) {
            profiles.put(
                    entry.getKey(),
                    computeMaxProfile(entry.getValue(), allTests, allQuizAttempts, questionPointsByTestId)
            );
        }
        profiles.computeIfAbsent(
                Optional.empty(),
                k -> computeMaxProfile(Collections.emptyList(), allTests, allQuizAttempts, questionPointsByTestId)
        );
        return profiles;
    }

    public static Map<AudienceScope.StudentAudience, KtMaxProfile> computeMaxProfilesByAudience(
            List<Student> students,
            Map<UUID, AcademicGroup> groupMap,
            List<Test> allTests,
            List<QuizAttempt> allQuizAttempts,
            Map<UUID, Integer> questionPointsByTestId
    ) {
        List<Student> safeStudents = students != null ? students : Collections.emptyList();
        Map<UUID, AcademicGroup> safeGroups = groupMap != null ? groupMap : Collections.emptyMap();
        List<Test> safeTests = allTests != null ? allTests : Collections.emptyList();
        List<QuizAttempt> safeAttempts = allQuizAttempts != null ? allQuizAttempts : Collections.emptyList();

        Map<AudienceScope.StudentAudience, List<Student>> byAudience = new HashMap<>();
        for (Student s : safeStudents) {
            if (s == null) {
                continue;
            }
            AudienceScope.StudentAudience aud = AudienceScope.resolveFromStudent(s, safeGroups);
            byAudience.computeIfAbsent(aud, k -> new ArrayList<>()).add(s);
        }

        Map<AudienceScope.StudentAudience, KtMaxProfile> profiles = new HashMap<>();
        for (Map.Entry<AudienceScope.StudentAudience, List<Student>> entry : byAudience.entrySet()) {
            AudienceScope.StudentAudience aud = entry.getKey();
            List<Student> bucketStudents = entry.getValue();
            Set<UUID> bucketStudentIds = new HashSet<>();
            for (Student s : bucketStudents) {
                if (s != null && s.getId() != null) {
                    bucketStudentIds.add(s.getId());
                }
            }
            Set<UUID> bucketCompletedTestIds = new HashSet<>();
            for (QuizAttempt qa : safeAttempts) {
                if (qa != null
                        && qa.getStatus() == QuizAttemptStatus.COMPLETED
                        && qa.getQuizId() != null
                        && bucketStudentIds.contains(qa.getStudentId())) {
                    bucketCompletedTestIds.add(qa.getQuizId());
                }
            }

            List<Test> scopedTests = safeTests.stream()
                    .filter(t -> t != null && (AudienceScope.isTestVisibleToStudent(t, aud)
                            || (t.getId() != null && bucketCompletedTestIds.contains(t.getId()))))
                    .toList();
            Set<UUID> scopedTestIds = new HashSet<>();
            for (Test t : scopedTests) {
                if (t.getId() != null) {
                    scopedTestIds.add(t.getId());
                }
            }
            List<QuizAttempt> scopedAttempts = safeAttempts.stream()
                    .filter(qa -> qa != null && (bucketStudentIds.contains(qa.getStudentId())
                            || (qa.getQuizId() != null && scopedTestIds.contains(qa.getQuizId()))))
                    .toList();

            profiles.put(
                    aud,
                    computeMaxProfile(bucketStudents, scopedTests, scopedAttempts, questionPointsByTestId)
            );
        }

        profiles.computeIfAbsent(
                AudienceScope.StudentAudience.NONE,
                k -> {
                    List<Test> publicTests = safeTests.stream()
                            .filter(t -> t != null && AudienceScope.isTestVisibleToStudent(t, AudienceScope.StudentAudience.NONE))
                            .toList();
                    return computeMaxProfile(Collections.emptyList(), publicTests, Collections.emptyList(), questionPointsByTestId);
                }
        );
        return profiles;
    }

    public static KtMaxProfile computeMaxProfile(
            List<Student> students,
            List<Test> allTests,
            List<QuizAttempt> allQuizAttempts,
            Map<UUID, Integer> questionPointsByTestId
    ) {
        List<Student> safeStudents = students != null ? students : Collections.emptyList();
        List<Test> safeTests = allTests != null ? allTests : Collections.emptyList();
        List<QuizAttempt> safeAttempts = allQuizAttempts != null ? allQuizAttempts : Collections.emptyList();
        Map<UUID, Integer> qPoints = questionPointsByTestId != null ? questionPointsByTestId : Collections.emptyMap();

        Set<UUID> testsWithCompletedAttempts = new HashSet<>();
        Map<UUID, Double> maxAttemptScoreByTest = new HashMap<>();
        for (QuizAttempt qa : QuizAttemptSelector.latestCompletedPerStudentAndQuiz(safeAttempts)) {
            if (qa != null && qa.getStatus() == QuizAttemptStatus.COMPLETED && qa.getQuizId() != null) {
                testsWithCompletedAttempts.add(qa.getQuizId());
                double sc = qa.getScore() != null ? clampNonNegative(qa.getScore()) : 0.0;
                maxAttemptScoreByTest.merge(qa.getQuizId(), sc, Math::max);
            }
        }

        double[] maxManual = new double[4];
        for (Student s : safeStudents) {
            if (s == null || !isRatedActiveStudent(s)) {
                continue;
            }
            maxManual[0] = Math.max(maxManual[0], clampManualKt(s.getKt1()));
            maxManual[1] = Math.max(maxManual[1], clampManualKt(s.getKt2()));
            maxManual[2] = Math.max(maxManual[2], clampManualKt(s.getKt3()));
            maxManual[3] = Math.max(maxManual[3], clampManualKt(s.getKt4()));
        }

        List<Test> allKtTests = safeTests.stream()
                .filter(t -> t != null && t.isControlPoint())
                .toList();

        List<Test> activeKtTests = allKtTests.stream()
                .filter(t -> t.getStatus() == TestStatus.PUBLISHED
                        || t.getStatus() == null
                        || testsWithCompletedAttempts.contains(t.getId()))
                .toList();

        boolean hasKtTestWithQuestions = activeKtTests.stream()
                .anyMatch(t -> qPoints.getOrDefault(t.getId(), 0) > 0);

        double[] slotMax = new double[4];
        boolean[] slotConfigured = new boolean[4];
        Map<UUID, Double> unslottedMax = new HashMap<>();

        if (hasKtTestWithQuestions) {
            for (Test t : activeKtTests) {
                int qSum = qPoints.getOrDefault(t.getId(), 0);
                double maxAttempt = maxAttemptScoreByTest.getOrDefault(t.getId(), 0.0);
                double testMax = qSum > 0 ? (double) qSum : maxAttempt;
                if (testMax <= 0.0) {
                    continue;
                }
                Integer ktNum = t.getEffectiveKtNumber();
                if (ktNum != null && ktNum >= 1 && ktNum <= 4) {
                    slotMax[ktNum - 1] = Math.max(slotMax[ktNum - 1], testMax);
                    slotConfigured[ktNum - 1] = true;
                } else {
                    unslottedMax.merge(t.getId(), testMax, Math::max);
                }
            }
            for (int i = 0; i < 4; i++) {
                if (maxManual[i] > 0.0) {
                    if (slotMax[i] > 0.0) {
                        slotMax[i] = Math.max(slotMax[i], maxManual[i]);
                    } else {
                        slotMax[i] = Math.max(DEFAULT_MANUAL_KT_MAX, maxManual[i]);
                    }
                    slotConfigured[i] = true;
                }
            }
            for (Test t : allKtTests) {
                if (t.getStatus() != TestStatus.DRAFT) {
                    continue;
                }
                Integer ktNum = t.getEffectiveKtNumber();
                if (ktNum != null && ktNum >= 1 && ktNum <= 4 && !slotConfigured[ktNum - 1]) {
                    int draftQSum = qPoints.getOrDefault(t.getId(), 0);
                    double plannedSlotMax = draftQSum > 0 ? (double) draftQSum : DEFAULT_MANUAL_KT_MAX;
                    slotMax[ktNum - 1] = Math.max(slotMax[ktNum - 1], plannedSlotMax);
                }
            }
        } else {
            double[] maxAttemptBySlot = new double[4];
            for (Test t : activeKtTests) {
                double maxAttempt = maxAttemptScoreByTest.getOrDefault(t.getId(), 0.0);
                Integer ktNum = t.getEffectiveKtNumber();
                if (ktNum != null && ktNum >= 1 && ktNum <= 4) {
                    maxAttemptBySlot[ktNum - 1] = Math.max(maxAttemptBySlot[ktNum - 1], maxAttempt);
                } else if (maxAttempt > 0.0) {
                    unslottedMax.merge(t.getId(), Math.max(DEFAULT_MANUAL_KT_MAX, maxAttempt), Math::max);
                }
            }
            for (int i = 0; i < 4; i++) {
                slotMax[i] = Math.max(DEFAULT_MANUAL_KT_MAX, Math.max(maxManual[i], maxAttemptBySlot[i]));
            }
        }

        double totalKtMax = slotMax[0] + slotMax[1] + slotMax[2] + slotMax[3]
                + unslottedMax.values().stream().mapToDouble(Double::doubleValue).sum();

        return new KtMaxProfile(
                roundToTwoDecimals(slotMax[0]),
                roundToTwoDecimals(slotMax[1]),
                roundToTwoDecimals(slotMax[2]),
                roundToTwoDecimals(slotMax[3]),
                roundToTwoDecimals(totalKtMax),
                unslottedMax
        );
    }

    public static double[] computeOnlineSlotScores(
            List<QuizAttempt> studentQuizzes,
            Map<UUID, Test> testMap
    ) {
        double[] onlineSlots = new double[4];
        if (studentQuizzes != null && testMap != null) {
            for (QuizAttempt qa : QuizAttemptSelector.latestCompletedByQuizId(studentQuizzes).values()) {
                if (qa != null && qa.getStatus() == QuizAttemptStatus.COMPLETED) {
                    Test t = testMap.get(qa.getQuizId());
                    if (t != null && t.isControlPoint()) {
                        double qScore = qa.getScore() != null
                                ? roundToTwoDecimals(clampNonNegative(qa.getScore()))
                                : 0.0;
                        Integer ktNum = t.getEffectiveKtNumber();
                        if (ktNum != null && ktNum >= 1 && ktNum <= 4) {
                            onlineSlots[ktNum - 1] = Math.max(onlineSlots[ktNum - 1], qScore);
                        }
                    }
                }
            }
        }
        return onlineSlots;
    }

    public static StudentKtResult computeStudentKt(
            Student student,
            List<QuizAttempt> studentQuizzes,
            Map<UUID, Test> testMap,
            KtMaxProfile maxProfile
    ) {
        double[] slotKt = new double[] {
                roundToTwoDecimals(clampManualKt(student.getKt1())),
                roundToTwoDecimals(clampManualKt(student.getKt2())),
                roundToTwoDecimals(clampManualKt(student.getKt3())),
                roundToTwoDecimals(clampManualKt(student.getKt4()))
        };
        boolean[] manualOverrides = new boolean[] {
                student.isKt1ManualOverride(),
                student.isKt2ManualOverride(),
                student.isKt3ManualOverride(),
                student.isKt4ManualOverride()
        };
        Map<UUID, Double> unslottedKt = new HashMap<>();

        if (studentQuizzes != null && testMap != null) {
            for (QuizAttempt qa : QuizAttemptSelector.latestCompletedByQuizId(studentQuizzes).values()) {
                if (qa != null && qa.getStatus() == QuizAttemptStatus.COMPLETED) {
                    Test t = testMap.get(qa.getQuizId());
                    if (t != null && t.isControlPoint()) {
                        double qScore = qa.getScore() != null
                                ? roundToTwoDecimals(clampNonNegative(qa.getScore()))
                                : 0.0;
                        Integer ktNum = t.getEffectiveKtNumber();
                        if (ktNum != null && ktNum >= 1 && ktNum <= 4) {
                            int idx = ktNum - 1;
                            if (!manualOverrides[idx]) {
                                slotKt[idx] = Math.max(slotKt[idx], qScore);
                            }
                        } else {
                            unslottedKt.merge(t.getId(), qScore, Math::max);
                        }
                    }
                }
            }
        }

        double totalKt = roundToTwoDecimals(
                slotKt[0] + slotKt[1] + slotKt[2] + slotKt[3]
                        + unslottedKt.values().stream().mapToDouble(Double::doubleValue).sum()
        );
        double maxTotalKt = maxProfile != null ? maxProfile.totalKtMax() : 0.0;
        double kPercent = maxTotalKt > 0.0
                ? roundToTwoDecimals(Math.max(0.0, Math.min((totalKt / maxTotalKt) * 100.0, 100.0)))
                : 0.0;

        return new StudentKtResult(
                slotKt[0],
                slotKt[1],
                slotKt[2],
                slotKt[3],
                totalKt,
                kPercent
        );
    }

    public static double clampManualKt(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return Math.max(0.0, Math.min(value, MAX_MANUAL_KT_SCORE));
    }

    private static double clampNonNegative(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return Math.max(0.0, value);
    }

    private static boolean isRatedActiveStudent(Student student) {
        StudentStatus status = student.getStatus();
        return status == null || status == StudentStatus.ACTIVE;
    }

    public static double roundToTwoDecimals(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
