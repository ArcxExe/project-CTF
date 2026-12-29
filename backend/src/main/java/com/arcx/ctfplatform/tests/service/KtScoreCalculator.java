package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentKtScore;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.repository.StudentKtScoreRepository;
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
            Map<UUID, Double> unslottedMaxByTestId,
            int ktCount,
            Map<Integer, Double> slotMaxScores
    ) {
        public KtMaxProfile(
                double kt1Max,
                double kt2Max,
                double kt3Max,
                double kt4Max,
                double totalKtMax,
                Map<UUID, Double> unslottedMaxByTestId
        ) {
            this(
                    kt1Max, kt2Max, kt3Max, kt4Max, totalKtMax, unslottedMaxByTestId,
                    GroupCurriculum.DEFAULT_KT_COUNT,
                    Map.of(1, kt1Max, 2, kt2Max, 3, kt3Max, 4, kt4Max)
            );
        }

        public double maxForSlot(int ktNumber) {
            if (slotMaxScores != null && slotMaxScores.containsKey(ktNumber)) {
                return slotMaxScores.get(ktNumber);
            }
            return switch (ktNumber) {
                case 1 -> kt1Max;
                case 2 -> kt2Max;
                case 3 -> kt3Max;
                case 4 -> kt4Max;
                default -> 0.0;
            };
        }
    }

    public record StudentKtResult(
            double kt1,
            double kt2,
            double kt3,
            double kt4,
            double totalKt,
            double kPercent,
            int ktCount,
            Map<Integer, Double> slotScores
    ) {
        public StudentKtResult(
                double kt1,
                double kt2,
                double kt3,
                double kt4,
                double totalKt,
                double kPercent
        ) {
            this(
                    kt1, kt2, kt3, kt4, totalKt, kPercent,
                    GroupCurriculum.DEFAULT_KT_COUNT,
                    Map.of(1, kt1, 2, kt2, 3, kt3, 4, kt4)
            );
        }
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
        return computeMaxProfilesByAudience(
                students, groupMap, allTests, allQuizAttempts, questionPointsByTestId, Collections.emptyMap()
        );
    }

    public static Map<AudienceScope.StudentAudience, KtMaxProfile> computeMaxProfilesByAudience(
            List<Student> students,
            Map<UUID, AcademicGroup> groupMap,
            List<Test> allTests,
            List<QuizAttempt> allQuizAttempts,
            Map<UUID, Integer> questionPointsByTestId,
            Map<UUID, Map<Integer, StudentKtScore>> extraKtScoresByStudent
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

            GroupCurriculum bucketCurriculum = aud.groupId() != null
                    ? GroupCurriculum.resolve(safeGroups.get(aud.groupId()))
                    : GroupCurriculum.DEFAULT;
            profiles.put(
                    aud,
                    computeMaxProfile(bucketStudents, scopedTests, scopedAttempts, questionPointsByTestId, bucketCurriculum, extraKtScoresByStudent)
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
        return computeMaxProfile(students, allTests, allQuizAttempts, questionPointsByTestId, GroupCurriculum.DEFAULT, Collections.emptyMap());
    }

    public static KtMaxProfile computeMaxProfile(
            List<Student> students,
            List<Test> allTests,
            List<QuizAttempt> allQuizAttempts,
            Map<UUID, Integer> questionPointsByTestId,
            GroupCurriculum curriculum,
            Map<UUID, Map<Integer, StudentKtScore>> extraKtScoresByStudent
    ) {
        GroupCurriculum safeCurriculum = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        int ktCount = Math.max(1, Math.min(safeCurriculum.ktCount(), GroupCurriculum.MAX_KT_COUNT));
        List<Student> safeStudents = students != null ? students : Collections.emptyList();
        List<Test> safeTests = allTests != null ? allTests : Collections.emptyList();
        List<QuizAttempt> safeAttempts = allQuizAttempts != null ? allQuizAttempts : Collections.emptyList();
        Map<UUID, Integer> qPoints = questionPointsByTestId != null ? questionPointsByTestId : Collections.emptyMap();
        Map<UUID, Map<Integer, StudentKtScore>> safeExtra = extraKtScoresByStudent != null ? extraKtScoresByStudent : Collections.emptyMap();

        Set<UUID> testsWithCompletedAttempts = new HashSet<>();
        Map<UUID, Double> maxAttemptScoreByTest = new HashMap<>();
        for (QuizAttempt qa : QuizAttemptSelector.latestCompletedPerStudentAndQuiz(safeAttempts)) {
            if (qa != null && qa.getStatus() == QuizAttemptStatus.COMPLETED && qa.getQuizId() != null) {
                testsWithCompletedAttempts.add(qa.getQuizId());
                double sc = qa.getScore() != null ? clampNonNegative(qa.getScore()) : 0.0;
                maxAttemptScoreByTest.merge(qa.getQuizId(), sc, Math::max);
            }
        }

        double[] maxManual = new double[ktCount];
        for (Student s : safeStudents) {
            if (s == null || !isRatedActiveStudent(s)) {
                continue;
            }
            Map<Integer, StudentKtScore> studentExtras = s.getId() != null
                    ? safeExtra.getOrDefault(s.getId(), Collections.emptyMap())
                    : Collections.emptyMap();
            for (int slot = 1; slot <= ktCount; slot++) {
                double maxAllowed = Math.max(MAX_MANUAL_KT_SCORE, safeCurriculum.ktMaxScore(slot));
                double score = readManualKtScore(s, slot, studentExtras);
                maxManual[slot - 1] = Math.max(maxManual[slot - 1], Math.min(clampNonNegative(score), maxAllowed));
            }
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

        double[] slotMax = new double[ktCount];
        boolean[] slotConfigured = new boolean[ktCount];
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
                if (ktNum != null && ktNum >= 1 && ktNum <= ktCount) {
                    slotMax[ktNum - 1] = Math.max(slotMax[ktNum - 1], testMax);
                    slotConfigured[ktNum - 1] = true;
                } else {
                    unslottedMax.merge(t.getId(), testMax, Math::max);
                }
            }
            for (int i = 0; i < ktCount; i++) {
                double defaultSlotMax = safeCurriculum.ktMaxScore(i + 1);
                if (maxManual[i] > 0.0) {
                    if (slotMax[i] <= 0.0) {
                        slotMax[i] = defaultSlotMax;
                    }
                    slotConfigured[i] = true;
                }
            }
            for (Test t : allKtTests) {
                if (t.getStatus() != TestStatus.DRAFT) {
                    continue;
                }
                Integer ktNum = t.getEffectiveKtNumber();
                if (ktNum != null && ktNum >= 1 && ktNum <= ktCount && !slotConfigured[ktNum - 1]) {
                    int draftQSum = qPoints.getOrDefault(t.getId(), 0);
                    double plannedSlotMax = draftQSum > 0 ? (double) draftQSum : safeCurriculum.ktMaxScore(ktNum);
                    slotMax[ktNum - 1] = Math.max(slotMax[ktNum - 1], plannedSlotMax);
                }
            }
        } else {
            for (Test t : activeKtTests) {
                double maxAttempt = maxAttemptScoreByTest.getOrDefault(t.getId(), 0.0);
                Integer ktNum = t.getEffectiveKtNumber();
                if ((ktNum == null || ktNum < 1 || ktNum > ktCount) && maxAttempt > 0.0) {
                    unslottedMax.merge(t.getId(), Math.max(DEFAULT_MANUAL_KT_MAX, maxAttempt), Math::max);
                }
            }
            for (int i = 0; i < ktCount; i++) {
                slotMax[i] = safeCurriculum.ktMaxScore(i + 1);
            }
        }

        double totalKtMax = unslottedMax.values().stream().mapToDouble(Double::doubleValue).sum();
        Map<Integer, Double> slotMaxMap = new java.util.LinkedHashMap<>();
        for (int i = 0; i < ktCount; i++) {
            double rounded = roundToTwoDecimals(slotMax[i]);
            slotMaxMap.put(i + 1, rounded);
            totalKtMax += rounded;
        }

        return new KtMaxProfile(
                slotMaxMap.getOrDefault(1, 0.0),
                slotMaxMap.getOrDefault(2, 0.0),
                slotMaxMap.getOrDefault(3, 0.0),
                slotMaxMap.getOrDefault(4, 0.0),
                roundToTwoDecimals(totalKtMax),
                unslottedMax,
                ktCount,
                Collections.unmodifiableMap(slotMaxMap)
        );
    }

    private static double readManualKtScore(Student student, int slot, Map<Integer, StudentKtScore> extras) {
        StudentKtScore extra = extras != null ? extras.get(slot) : null;
        if (extra != null) {
            return extra.getScore();
        }
        return switch (slot) {
            case 1 -> student.getKt1();
            case 2 -> student.getKt2();
            case 3 -> student.getKt3();
            case 4 -> student.getKt4();
            default -> 0.0;
        };
    }

    private static boolean readManualKtOverride(Student student, int slot, Map<Integer, StudentKtScore> extras) {
        StudentKtScore extra = extras != null ? extras.get(slot) : null;
        if (extra != null) {
            return extra.isManualOverride();
        }
        return switch (slot) {
            case 1 -> student.isKt1ManualOverride();
            case 2 -> student.isKt2ManualOverride();
            case 3 -> student.isKt3ManualOverride();
            case 4 -> student.isKt4ManualOverride();
            default -> false;
        };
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
        return computeStudentKt(student, studentQuizzes, testMap, maxProfile, GroupCurriculum.DEFAULT, Collections.emptyMap());
    }

    public static StudentKtResult computeStudentKt(
            Student student,
            List<QuizAttempt> studentQuizzes,
            Map<UUID, Test> testMap,
            KtMaxProfile maxProfile,
            GroupCurriculum curriculum,
            Map<Integer, StudentKtScore> extraKtScores
    ) {
        GroupCurriculum safeCurriculum = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        int ktCount = maxProfile != null && maxProfile.ktCount() > 0
                ? Math.max(1, Math.min(maxProfile.ktCount(), GroupCurriculum.MAX_KT_COUNT))
                : safeCurriculum.ktCount();
        double[] slotKt = new double[ktCount];
        boolean[] manualOverrides = new boolean[ktCount];
        for (int slot = 1; slot <= ktCount; slot++) {
            double maxAllowed = Math.max(MAX_MANUAL_KT_SCORE, safeCurriculum.ktMaxScore(slot));
            double raw = readManualKtScore(student, slot, extraKtScores);
            slotKt[slot - 1] = roundToTwoDecimals(Math.min(clampNonNegative(raw), maxAllowed));
            manualOverrides[slot - 1] = readManualKtOverride(student, slot, extraKtScores);
        }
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
                        if (ktNum != null && ktNum >= 1 && ktNum <= ktCount) {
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

        double totalKt = unslottedKt.values().stream().mapToDouble(Double::doubleValue).sum();
        Map<Integer, Double> slotScoreMap = new java.util.LinkedHashMap<>();
        for (int i = 0; i < ktCount; i++) {
            double rounded = roundToTwoDecimals(slotKt[i]);
            slotScoreMap.put(i + 1, rounded);
            totalKt += rounded;
        }
        totalKt = roundToTwoDecimals(totalKt);
        double maxTotalKt = maxProfile != null ? maxProfile.totalKtMax() : 0.0;
        double kPercent = maxTotalKt > 0.0
                ? roundToTwoDecimals(Math.max(0.0, Math.min((totalKt / maxTotalKt) * 100.0, 100.0)))
                : 0.0;

        return new StudentKtResult(
                slotScoreMap.getOrDefault(1, 0.0),
                slotScoreMap.getOrDefault(2, 0.0),
                slotScoreMap.getOrDefault(3, 0.0),
                slotScoreMap.getOrDefault(4, 0.0),
                totalKt,
                kPercent,
                ktCount,
                Collections.unmodifiableMap(slotScoreMap)
        );
    }

    public static boolean clearManualKtOverride(
            Student student,
            Test test,
            StudentKtScoreRepository studentKtScoreRepository
    ) {
        if (student == null || test == null || !test.isControlPoint()) {
            return false;
        }
        Integer ktNum = test.getEffectiveKtNumber();
        if (ktNum == null || ktNum < 1) {
            return false;
        }
        boolean studentChanged = false;
        switch (ktNum) {
            case 1 -> {
                if (student.isKt1ManualOverride()) {
                    student.setKt1ManualOverride(false);
                    student.setKt1(0.0);
                    studentChanged = true;
                }
            }
            case 2 -> {
                if (student.isKt2ManualOverride()) {
                    student.setKt2ManualOverride(false);
                    student.setKt2(0.0);
                    studentChanged = true;
                }
            }
            case 3 -> {
                if (student.isKt3ManualOverride()) {
                    student.setKt3ManualOverride(false);
                    student.setKt3(0.0);
                    studentChanged = true;
                }
            }
            case 4 -> {
                if (student.isKt4ManualOverride()) {
                    student.setKt4ManualOverride(false);
                    student.setKt4(0.0);
                    studentChanged = true;
                }
            }
            default -> {
                // Dynamic KT slots 5+ are stored in student_kt_scores
            }
        }
        if (studentKtScoreRepository != null && student.getId() != null) {
            studentKtScoreRepository.findByStudentIdAndKtNumber(student.getId(), ktNum)
                    .ifPresent(record -> {
                        if (record.isManualOverride()) {
                            record.setManualOverride(false);
                            record.setScore(0.0);
                            studentKtScoreRepository.save(record);
                        }
                    });
        }
        return studentChanged;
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
