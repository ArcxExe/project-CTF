package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.attendance.dto.StudentAttendanceRowDto;
import com.arcx.ctfplatform.academic.attendance.service.AttendanceService;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService.LeaderboardEntry;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminAnalyticsService {

    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final LeaderboardService leaderboardService;
    private final AttemptRepository attemptRepository;
    private final CtfTaskRepository ctfTaskRepository;
    private final LabScoreRepository labScoreRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;

    @Autowired(required = false)
    private StudentLabRepository studentLabRepository;

    @Autowired(required = false)
    private AttendanceService attendanceService;

    @Autowired(required = false)
    private QuizQuestionRepository quizQuestionRepository;

    @Autowired(required = false)
    private com.arcx.ctfplatform.students.service.lab.LabScoreService labScoreService;

    @Autowired(required = false)
    private CourseSettingsService courseSettingsService;

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setLabScoreService(com.arcx.ctfplatform.students.service.lab.LabScoreService labScoreService) {
        this.labScoreService = labScoreService;
    }

    public void setCourseSettingsService(CourseSettingsService courseSettingsService) {
        this.courseSettingsService = courseSettingsService;
    }

    @Autowired
    public AdminAnalyticsService(
            StudentRepository studentRepository,
            AcademicGroupRepository academicGroupRepository,
            LeaderboardService leaderboardService,
            AttemptRepository attemptRepository,
            CtfTaskRepository ctfTaskRepository,
            LabScoreRepository labScoreRepository,
            QuizAttemptRepository quizAttemptRepository,
            TestRepository testRepository
    ) {
        this.studentRepository = studentRepository;
        this.academicGroupRepository = academicGroupRepository;
        this.leaderboardService = leaderboardService;
        this.attemptRepository = attemptRepository;
        this.ctfTaskRepository = ctfTaskRepository;
        this.labScoreRepository = labScoreRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.testRepository = testRepository;
    }

    public record GroupMetrics(
            int maxLabScore,
            int maxCtfScore,
            double avgLabScore,
            double avgCtfScore,
            double admissionPercentage,
            int blockedOrDisqualifiedCount,
            double avgLabPercent,
            double avgKtScore,
            double avgKtPercent,
            double avgCtfPercent,
            double avgSScore,
            double labAdmissionPercentage,
            double avgAttendancePercent,
            int grade5Count,
            int grade4Count,
            int grade3Count,
            int grade2Count,
            double maxKtScore,
            int ctfNorm
    ) {
        public GroupMetrics(
                int maxLabScore,
                int maxCtfScore,
                double avgLabScore,
                double avgCtfScore,
                double admissionPercentage,
                int blockedOrDisqualifiedCount,
                double avgLabPercent,
                double avgKtScore,
                double avgKtPercent,
                double avgCtfPercent,
                double avgSScore,
                double labAdmissionPercentage,
                double avgAttendancePercent,
                int grade5Count,
                int grade4Count,
                int grade3Count,
                int grade2Count,
                double maxKtScore
        ) {
            this(
                    maxLabScore,
                    maxCtfScore,
                    avgLabScore,
                    avgCtfScore,
                    admissionPercentage,
                    blockedOrDisqualifiedCount,
                    avgLabPercent,
                    avgKtScore,
                    avgKtPercent,
                    avgCtfPercent,
                    avgSScore,
                    labAdmissionPercentage,
                    avgAttendancePercent,
                    grade5Count,
                    grade4Count,
                    grade3Count,
                    grade2Count,
                    maxKtScore,
                    StudentScoreCalculator.DEFAULT_CTF_NORM
            );
        }

        public GroupMetrics(
                int maxLabScore,
                int maxCtfScore,
                double avgLabScore,
                double avgCtfScore,
                double admissionPercentage,
                int blockedOrDisqualifiedCount
        ) {
            this(
                    maxLabScore,
                    maxCtfScore,
                    avgLabScore,
                    avgCtfScore,
                    admissionPercentage,
                    blockedOrDisqualifiedCount,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    0,
                    0,
                    0,
                    0,
                    100.0,
                    StudentScoreCalculator.DEFAULT_CTF_NORM
            );
        }
    }

    public record StudentAnalytics(
            UUID id,
            String fullName,
            String fio,
            Integer pairNumber,
            String groupName,
            String status,
            int labScore,
            double exactLabScore,
            int acceptedLabsCount,
            boolean isEligible,
            double lPercent,
            double ktScore,
            double kPercent,
            double totalPoints,
            int ctfScore,
            double ctfCoeff,
            double cPercent,
            String token,
            double v1,
            double v2,
            double totalScore,
            double totalScore100,
            double sScore,
            String recommendedGrade,
            int numericGrade,
            double attendancePercent,
            double maxKtScore,
            double maxTotalPoints,
            int ctfNorm
    ) {
        public StudentAnalytics(
                UUID id,
                String fullName,
                String status,
                int labScore,
                int ctfScore,
                double v1,
                double v2,
                double totalScore,
                double totalScore100,
                String recommendedGrade
        ) {
            this(
                    id,
                    fullName,
                    fullName,
                    null,
                    "",
                    status,
                    labScore,
                    labScore,
                    0,
                    !"Н/Д".equals(recommendedGrade),
                    v1,
                    0.0,
                    0.0,
                    labScore,
                    ctfScore,
                    roundStatic(Math.min(ctfScore / StudentScoreCalculator.MAX_CTF_SCORE, 1.0)),
                    v2,
                    null,
                    v1,
                    v2,
                    totalScore,
                    totalScore100,
                    totalScore100,
                    recommendedGrade,
                    parseNumericGrade(recommendedGrade),
                    0.0,
                    100.0,
                    243.0,
                    StudentScoreCalculator.DEFAULT_CTF_NORM
            );
        }

        private static int parseNumericGrade(String rec) {
            if (rec == null || "Н/Д".equals(rec)) return 2;
            try {
                return Integer.parseInt(rec.trim());
            } catch (NumberFormatException e) {
                return 2;
            }
        }
    }

    public record AnalyticsSummary(
            GroupMetrics metrics,
            List<StudentAnalytics> students
    ) {}

    public record TaskAnalytics(
            UUID challengeId,
            String challengeName,
            double solvePercentage,
            String firstBloodStudentName,
            String firstBloodTime,
            int incorrectAttempts
    ) {}

    public record StudentTestAnalytics(
            UUID studentId,
            String studentName,
            String groupName,
            UUID testId,
            String testTitle,
            String status,
            int score,
            int maxScore,
            double percentage,
            int passingScore,
            String date
    ) {}

    public record StudentChallengeAnalytics(
            UUID studentId,
            String studentName,
            String groupName,
            UUID challengeId,
            String challengeName,
            String category,
            int maxScore,
            boolean solved,
            int scoreAwarded,
            int attemptsCount,
            String date
    ) {}

    @Transactional(readOnly = true)
    public AnalyticsSummary getGroupAnalytics(UUID groupId, UUID flowId) {
        List<Student> allStudents = studentRepository.findAll();
        List<Student> students = filterStudents(allStudents, groupId, flowId);

        String scopeType = "GLOBAL";
        UUID scopeId = null;
        if (groupId != null) {
            scopeType = "GROUP";
            scopeId = groupId;
        } else if (flowId != null) {
            scopeType = "FLOW";
            scopeId = flowId;
        }

        List<LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(scopeType, scopeId);
        Map<UUID, LeaderboardEntry> leadMap = leaderboard.stream()
                .collect(Collectors.toMap(LeaderboardEntry::studentId, l -> l, (a, b) -> a));

        List<Test> allTests = testRepository.findAll();
        Map<UUID, Test> testMap = allTests.stream()
                .collect(Collectors.toMap(Test::getId, t -> t, (a, b) -> a));
        List<QuizAttempt> allQuizAttempts = quizAttemptRepository.findAll();
        Map<UUID, List<QuizAttempt>> quizzesByStudent = allQuizAttempts.stream()
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId));
        List<QuizQuestion> allQuestions = quizQuestionRepository != null
                ? quizQuestionRepository.findAll()
                : Collections.emptyList();
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(allQuestions);
        Map<Optional<UUID>, KtScoreCalculator.KtMaxProfile> ktMaxProfilesByFlow =
                KtScoreCalculator.computeMaxProfilesByFlow(
                        allStudents,
                        groupMap,
                        allTests,
                        allQuizAttempts,
                        questionPointsByTestId
                );
        KtScoreCalculator.KtMaxProfile defaultKtMaxProfile = ktMaxProfilesByFlow.get(Optional.empty());
        KtScoreCalculator.KtMaxProfile summaryKtMaxProfile = flowId != null
                ? ktMaxProfilesByFlow.getOrDefault(Optional.of(flowId), defaultKtMaxProfile)
                : (groupId != null && groupMap.get(groupId) != null
                        ? ktMaxProfilesByFlow.getOrDefault(Optional.ofNullable(groupMap.get(groupId).getStreamId()), defaultKtMaxProfile)
                        : KtScoreCalculator.computeMaxProfile(students, allTests, allQuizAttempts, questionPointsByTestId));
        double maxKtScore = summaryKtMaxProfile.totalKtMax();
        double maxTotalPoints = roundStatic(143.0 + maxKtScore);
        boolean hasRealKtData = !allQuizAttempts.isEmpty() || !allTests.isEmpty();

        Map<UUID, Double> attendanceMap = new HashMap<>();
        if (attendanceService != null) {
            try {
                List<StudentAttendanceRowDto> attRows = attendanceService.getGroupAttendanceSheet(groupId, flowId);
                for (StudentAttendanceRowDto r : attRows) {
                    attendanceMap.put(r.studentId(), r.attendancePercent());
                }
            } catch (Exception ignored) {
            }
        }

        int maxLab = 0;
        int maxCtf = 0;
        double sumLab = 0.0;
        double sumCtf = 0.0;
        double sumLPercent = 0.0;
        double sumKtScore = 0.0;
        double sumKPercent = 0.0;
        double sumCPercent = 0.0;
        double sumSScore = 0.0;
        double sumAttendance = 0.0;
        int activeCount = 0;
        int enrolledCount = 0;
        int blockedCount = 0;
        int eligibleLabsCount = 0;
        int grade5 = 0;
        int grade4 = 0;
        int grade3 = 0;
        int grade2 = 0;

        List<UUID> studentIds = students.stream()
                .map(Student::getId)
                .filter(java.util.Objects::nonNull)
                .toList();
        Map<UUID, com.arcx.ctfplatform.students.service.lab.LabScoreService.StudentLabSummary> labSummaries =
                (labScoreService != null && !studentIds.isEmpty())
                        ? labScoreService.getLabSummariesForStudents(studentIds)
                        : null;
        List<LabScore> batchLabScores = (labSummaries == null && !studentIds.isEmpty())
                ? labScoreRepository.findAllByStudentIdIn(studentIds)
                : Collections.emptyList();
        Map<UUID, LabScore> labScoreByStudent = new HashMap<>();
        if (batchLabScores != null) {
            for (LabScore ls : batchLabScores) {
                if (ls != null && ls.getStudent() != null && ls.getStudent().getId() != null) {
                    labScoreByStudent.putIfAbsent(ls.getStudent().getId(), ls);
                }
            }
        }
        List<StudentLab> batchStudentLabs = (studentLabRepository != null && !studentIds.isEmpty())
                ? studentLabRepository.findAllByStudentIdIn(studentIds)
                : Collections.emptyList();
        Map<UUID, List<StudentLab>> studentLabsByStudent = new HashMap<>();
        if (batchStudentLabs != null) {
            for (StudentLab sl : batchStudentLabs) {
                if (sl != null && sl.getStudent() != null && sl.getStudent().getId() != null) {
                    studentLabsByStudent.computeIfAbsent(sl.getStudent().getId(), k -> new ArrayList<>()).add(sl);
                }
            }
        }

        int ctfNorm = courseSettingsService != null
                ? courseSettingsService.getCtfNorm()
                : StudentScoreCalculator.DEFAULT_CTF_NORM;
        double effectiveCtfNorm = StudentScoreCalculator.sanitizeCtfNorm(ctfNorm);

        List<StudentAnalytics> studentAnalyticsList = new ArrayList<>();

        for (Student s : students) {
            LeaderboardEntry entry = leadMap.get(s.getId());
            StudentStatus status = s.getStatus() != null ? s.getStatus() : StudentStatus.ACTIVE;
            boolean isDisqualified = status == StudentStatus.DISQUALIFIED;
            boolean isActiveRated = status == StudentStatus.ACTIVE;
            boolean isGradeCounted = isActiveRated || isDisqualified;

            if (status != StudentStatus.OUT_OF_RATING) {
                enrolledCount++;
            }
            if (isActiveRated) {
                activeCount++;
            } else if (status == StudentStatus.BLOCKED || status == StudentStatus.DISQUALIFIED) {
                blockedCount++;
            }

            AcademicGroup sGroup = s.getGroupId() != null
                    ? groupMap.getOrDefault(s.getGroupId(), s.getAcademicGroup())
                    : s.getAcademicGroup();
            UUID studentFlowId = sGroup != null ? sGroup.getStreamId() : null;
            KtScoreCalculator.KtMaxProfile studentKtMaxProfile = ktMaxProfilesByFlow.getOrDefault(
                    Optional.ofNullable(studentFlowId),
                    summaryKtMaxProfile
            );
            double studentMaxKt = studentKtMaxProfile.totalKtMax();
            double studentMaxTotalPoints = roundStatic(143.0 + studentMaxKt);

            double exactLabScore;
            int labScore;
            int acceptedLabsCount;
            int ctfScore;
            double lPercent;
            double kPercent;
            double ktScore;
            double cPercent;
            double ctfCoeff;
            double sCoeff;
            double totalPoints;
            boolean isEligible;
            String recGrade;
            int numericGrade;

            if (isDisqualified) {
                exactLabScore = 0.0;
                labScore = 0;
                acceptedLabsCount = 0;
                ctfScore = 0;
                lPercent = 0.0;
                kPercent = 0.0;
                ktScore = 0.0;
                cPercent = 0.0;
                ctfCoeff = 0.0;
                sCoeff = 0.0;
                totalPoints = 0.0;
                isEligible = false;
                recGrade = "2";
                numericGrade = 2;
            } else {
                List<StudentLab> sLabs = studentLabsByStudent.containsKey(s.getId())
                        ? studentLabsByStudent.get(s.getId())
                        : ((studentLabRepository != null && studentLabsByStudent.isEmpty())
                                ? studentLabRepository.findAllByStudentId(s.getId())
                                : Collections.emptyList());
                acceptedLabsCount = sLabs != null
                        ? (int) sLabs.stream().filter(StudentLab::isAccepted).count()
                        : 0;

                com.arcx.ctfplatform.students.service.lab.LabScoreService.StudentLabSummary labSummary =
                        labSummaries != null ? labSummaries.get(s.getId()) : null;

                if (labSummary != null) {
                    exactLabScore = roundStatic(Math.min(Math.max(0.0, labSummary.finalScore()), 143.0));
                    labScore = (int) Math.round(exactLabScore);
                    isEligible = entry != null ? entry.isEligible() : labSummary.isEligible();
                } else {
                    Optional<LabScore> labScoreOpt = labScoreByStudent.containsKey(s.getId())
                            ? Optional.of(labScoreByStudent.get(s.getId()))
                            : (labScoreByStudent.isEmpty() ? labScoreRepository.findByStudentId(s.getId()) : Optional.empty());

                    if (sLabs != null && !sLabs.isEmpty()) {
                        double sum = roundStatic(Math.min(sLabs.stream().mapToDouble(StudentLab::getScore).sum(), 143.0));
                        if (labScoreOpt.isPresent()
                                && (labScoreOpt.get().isManualScoreOverride()
                                        || labScoreOpt.get().getScore() != (int) Math.round(sum))) {
                            exactLabScore = roundStatic(Math.min(labScoreOpt.get().getScore(), 143.0));
                        } else {
                            exactLabScore = sum;
                        }
                    } else if (labScoreOpt.isPresent()) {
                        exactLabScore = roundStatic(Math.min(labScoreOpt.get().getScore(), 143.0));
                        if (studentLabRepository == null && labScoreOpt.get().isEligible()) {
                            acceptedLabsCount = 8;
                        }
                    } else if (entry != null && entry.lPercent() > 0) {
                        exactLabScore = roundStatic((entry.lPercent() / 100.0) * 143.0);
                        if (studentLabRepository == null && entry.isEligible()) {
                            acceptedLabsCount = 8;
                        }
                    } else {
                        exactLabScore = 0.0;
                    }
                    labScore = (int) Math.round(exactLabScore);
                    isEligible = entry != null && entry.isEligible();
                }

                ctfScore = entry != null ? entry.ctfScore() : 0;

                lPercent = entry != null ? entry.lPercent() : roundStatic(Math.min((exactLabScore / 143.0) * 100.0, 100.0));
                KtScoreCalculator.StudentKtResult ktResult = KtScoreCalculator.computeStudentKt(
                        s,
                        quizzesByStudent.getOrDefault(s.getId(), Collections.emptyList()),
                        testMap,
                        studentKtMaxProfile
                );
                if (ktResult.totalKt() > 0 || hasRealKtData) {
                    ktScore = ktResult.totalKt();
                    kPercent = entry != null && !hasRealKtData ? entry.kPercent() : ktResult.kPercent();
                } else if (entry != null && entry.kPercent() > 0) {
                    kPercent = entry.kPercent();
                    ktScore = roundStatic((kPercent / 100.0) * studentMaxKt);
                } else {
                    ktScore = 0.0;
                    kPercent = 0.0;
                }
                cPercent = entry != null ? entry.cPercent() : 0.0;
                ctfCoeff = roundStatic(Math.min(ctfScore / effectiveCtfNorm, 1.0));
                sCoeff = entry != null ? entry.sScore() : 0.0;
                totalPoints = roundStatic(exactLabScore + ktScore);
                if (studentLabRepository == null && isEligible && acceptedLabsCount == 0) {
                    acceptedLabsCount = 8;
                }

                recGrade = entry != null && entry.recommendedGrade() != null
                        ? String.valueOf(entry.recommendedGrade())
                        : "Н/Д";
                numericGrade = (isEligible && entry != null && entry.recommendedGrade() != null)
                        ? entry.recommendedGrade()
                        : 2;
            }

            double attPct = attendanceMap.getOrDefault(s.getId(), 0.0);

            if (isActiveRated) {
                if (labScore > maxLab) maxLab = labScore;
                if (ctfScore > maxCtf) maxCtf = ctfScore;
                if (isEligible) {
                    eligibleLabsCount++;
                }
                sumLab += exactLabScore;
                sumCtf += ctfScore;
                sumLPercent += lPercent;
                sumKtScore += ktScore;
                sumKPercent += kPercent;
                sumCPercent += cPercent;
                sumSScore += sCoeff;
                sumAttendance += attPct;
            }

            if (isGradeCounted) {
                switch (numericGrade) {
                    case 5 -> grade5++;
                    case 4 -> grade4++;
                    case 3 -> grade3++;
                    default -> grade2++;
                }
            }

            String groupName = entry != null && entry.groupName() != null
                    ? entry.groupName()
                    : (sGroup != null ? sGroup.getName() : "Без группы");

            studentAnalyticsList.add(new StudentAnalytics(
                    s.getId(),
                    s.getFirstName() + " " + s.getLastName(),
                    s.getFullName(),
                    s.getPairNumber(),
                    groupName,
                    status.name(),
                    labScore,
                    exactLabScore,
                    acceptedLabsCount,
                    isEligible,
                    lPercent,
                    ktScore,
                    kPercent,
                    totalPoints,
                    ctfScore,
                    ctfCoeff,
                    cPercent,
                    s.getTokenInfo(),
                    lPercent,
                    cPercent,
                    sCoeff,
                    sCoeff,
                    sCoeff,
                    recGrade,
                    numericGrade,
                    attPct,
                    studentMaxKt,
                    studentMaxTotalPoints,
                    ctfNorm
            ));
        }

        int n = activeCount;
        double avgLab = n == 0 ? 0.0 : roundStatic(sumLab / n);
        double avgCtf = n == 0 ? 0.0 : roundStatic(sumCtf / n);
        double admissionPct = enrolledCount == 0 ? 0.0 : roundStatic(((double) activeCount / enrolledCount) * 100.0);
        double avgLPercent = n == 0 ? 0.0 : roundStatic(sumLPercent / n);
        double avgKtScore = n == 0 ? 0.0 : roundStatic(sumKtScore / n);
        double avgKPercent = n == 0 ? 0.0 : roundStatic(sumKPercent / n);
        double avgCPercent = n == 0 ? 0.0 : roundStatic(sumCPercent / n);
        double avgSScore = n == 0 ? 0.0 : roundStatic(sumSScore / n);
        double labAdmissionPct = n == 0 ? 0.0 : roundStatic(((double) eligibleLabsCount / n) * 100.0);
        double avgAttPct = n == 0 ? 0.0 : roundStatic(sumAttendance / n);

        GroupMetrics metrics = new GroupMetrics(
                maxLab,
                maxCtf,
                avgLab,
                avgCtf,
                admissionPct,
                blockedCount,
                avgLPercent,
                avgKtScore,
                avgKPercent,
                avgCPercent,
                avgSScore,
                labAdmissionPct,
                avgAttPct,
                grade5,
                grade4,
                grade3,
                grade2,
                maxKtScore,
                ctfNorm
        );

        return new AnalyticsSummary(metrics, studentAnalyticsList);
    }

    @Transactional(readOnly = true)
    public List<TaskAnalytics> getTaskAnalytics(UUID groupId, UUID flowId) {
        List<Student> students = filterStudents(studentRepository.findAll(), groupId, flowId);

        Map<UUID, Student> studentMap = students.stream()
                .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));
        Set<UUID> studentIds = studentMap.keySet();

        List<CtfTask> tasks = ctfTaskRepository.findAll();
        List<Attempt> allAttempts = attemptRepository.findAll();
        Map<UUID, List<Attempt>> attemptsByTask = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getTaskId));

        List<TaskAnalytics> taskAnalyticsList = new ArrayList<>();

        for (CtfTask task : tasks) {
            List<Attempt> attempts = attemptsByTask.getOrDefault(task.getId(), Collections.emptyList());

            List<Attempt> filteredAttempts = attempts.stream()
                    .filter(a -> studentIds.contains(a.getStudentId()))
                    .toList();

            List<Attempt> correctAttempts = filteredAttempts.stream()
                    .filter(Attempt::isCorrect)
                    .sorted(Comparator.comparing(Attempt::getSubmittedAt))
                    .toList();

            long solvedStudentsCount = correctAttempts.stream()
                    .map(Attempt::getStudentId)
                    .distinct()
                    .count();

            double solvePercentage = studentIds.isEmpty() ? 0.0 : ((double) solvedStudentsCount / studentIds.size()) * 100.0;

            String fbStudent = "-";
            String fbTime = "-";
            if (!correctAttempts.isEmpty()) {
                Attempt fb = correctAttempts.get(0);
                Student fbStudentEntity = studentMap.get(fb.getStudentId());
                if (fbStudentEntity != null) {
                    fbStudent = fbStudentEntity.getFullName();
                    fbTime = fb.getSubmittedAt().toString();
                }
            }

            int incorrectCount = (int) filteredAttempts.stream().filter(a -> !a.isCorrect()).count();

            taskAnalyticsList.add(new TaskAnalytics(
                    task.getId(),
                    task.getTitle(),
                    solvePercentage,
                    fbStudent,
                    fbTime,
                    incorrectCount
            ));
        }

        return taskAnalyticsList;
    }

    @Transactional(readOnly = true)
    public List<StudentTestAnalytics> getStudentTestAnalytics(UUID groupId, UUID flowId) {
        List<Student> students = filterStudents(studentRepository.findAll(), groupId, flowId);

        List<Test> tests = testRepository.findAll();
        List<Test> publishedTests = tests.stream()
                .filter(t -> t.getStatus() == com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED)
                .toList();

        List<QuizQuestion> allQuestions = quizQuestionRepository != null
                ? quizQuestionRepository.findAll()
                : Collections.emptyList();
        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(allQuestions);

        List<QuizAttempt> allAttempts = quizAttemptRepository.findAll();
        Map<UUID, List<QuizAttempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId));

        List<StudentTestAnalytics> result = new ArrayList<>();

        for (Student s : students) {
            List<QuizAttempt> studentAttempts = attemptsByStudent.getOrDefault(s.getId(), Collections.emptyList());
            Map<UUID, QuizAttempt> attemptByQuiz = studentAttempts.stream()
                    .collect(Collectors.toMap(
                            QuizAttempt::getQuizId,
                            qa -> qa,
                            AdminAnalyticsService::selectPreferredAttempt
                    ));

            String studentName = s.getFullName();
            if (studentName.isBlank()) {
                studentName = s.getFirstName() + " " + s.getLastName();
            }
            String groupName = s.getAcademicGroup() != null ? s.getAcademicGroup().getName() : "Без группы";

            for (Test t : publishedTests) {
                QuizAttempt attempt = attemptByQuiz.get(t.getId());
                String status = "NOT_STARTED";
                int score = 0;
                int maxScore = questionPointsByTestId.getOrDefault(t.getId(), 0);
                double percentage = 0.0;
                String date = "-";

                if (attempt != null) {
                    status = attempt.getStatus().name();
                    score = attempt.getScore() != null ? (int) Math.round(attempt.getScore()) : 0;
                    if (maxScore > 0) {
                        percentage = roundStatic(Math.max(0.0, Math.min((score / (double) maxScore) * 100.0, 100.0)));
                    }
                    Instant time = attempt.getCompletedAt() != null ? attempt.getCompletedAt() : attempt.getStartedAt();
                    if (time != null) {
                        date = time.toString();
                    }
                }

                result.add(new StudentTestAnalytics(
                        s.getId(),
                        studentName,
                        groupName,
                        t.getId(),
                        t.getTitle(),
                        status,
                        score,
                        maxScore,
                        percentage,
                        t.getPassingScore(),
                        date
                ));
            }
        }

        return result;
    }

    @Transactional(readOnly = true)
    public List<StudentChallengeAnalytics> getStudentChallengeAnalytics(UUID groupId, UUID flowId) {
        List<Student> students = filterStudents(studentRepository.findAll(), groupId, flowId);

        List<CtfTask> tasks = ctfTaskRepository.findAll();
        List<Attempt> allAttempts = attemptRepository.findAll();

        Map<UUID, List<Attempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));

        List<StudentChallengeAnalytics> result = new ArrayList<>();

        for (Student s : students) {
            String studentName = s.getFullName();
            if (studentName.isBlank()) {
                studentName = s.getFirstName() + " " + s.getLastName();
            }
            String groupName = s.getAcademicGroup() != null ? s.getAcademicGroup().getName() : "Без группы";

            List<Attempt> studentAttempts = attemptsByStudent.getOrDefault(s.getId(), Collections.emptyList());
            Map<UUID, List<Attempt>> attemptsByTask = studentAttempts.stream()
                    .collect(Collectors.groupingBy(Attempt::getTaskId));

            for (CtfTask task : tasks) {
                List<Attempt> taskAttempts = attemptsByTask.getOrDefault(task.getId(), Collections.emptyList());

                boolean solved = false;
                int scoreAwarded = 0;
                int attemptsCount = taskAttempts.size();
                String date = "-";

                Optional<Attempt> correctAttemptOpt = taskAttempts.stream()
                        .filter(Attempt::isCorrect)
                        .min(Comparator.comparing(Attempt::getSubmittedAt));

                if (correctAttemptOpt.isPresent()) {
                    solved = true;
                    Attempt correct = correctAttemptOpt.get();
                    scoreAwarded = correct.getScoreAwarded() != null ? correct.getScoreAwarded() : 0;
                    date = correct.getSubmittedAt().toString();
                } else if (!taskAttempts.isEmpty()) {
                    Optional<Attempt> latestAttemptOpt = taskAttempts.stream()
                            .max(Comparator.comparing(Attempt::getSubmittedAt));
                    if (latestAttemptOpt.isPresent()) {
                        date = latestAttemptOpt.get().getSubmittedAt().toString();
                    }
                }

                result.add(new StudentChallengeAnalytics(
                        s.getId(),
                        studentName,
                        groupName,
                        task.getId(),
                        task.getTitle(),
                        task.getCategory(),
                        task.getMaxScore(),
                        solved,
                        scoreAwarded,
                        attemptsCount,
                        date
                ));
            }
        }

        return result;
    }

    private List<Student> filterStudents(List<Student> students, UUID groupId, UUID flowId) {
        if (groupId != null) {
            return students.stream().filter(s -> groupId.equals(s.getGroupId())).toList();
        }
        if (flowId != null) {
            Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                    .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));
            return students.stream()
                    .filter(s -> s.getGroupId() != null)
                    .filter(s -> {
                        AcademicGroup g = groupMap.get(s.getGroupId());
                        return g != null && flowId.equals(g.getStreamId());
                    })
                    .toList();
        }
        return students;
    }

    private static QuizAttempt selectPreferredAttempt(QuizAttempt first, QuizAttempt second) {
        if (first == null) {
            return second;
        }
        if (second == null) {
            return first;
        }
        boolean firstCompleted = first.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED;
        boolean secondCompleted = second.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED;
        if (firstCompleted != secondCompleted) {
            return firstCompleted ? first : second;
        }
        double firstScore = first.getScore() != null ? first.getScore() : -1.0;
        double secondScore = second.getScore() != null ? second.getScore() : -1.0;
        int scoreCmp = Double.compare(firstScore, secondScore);
        if (scoreCmp != 0) {
            return scoreCmp > 0 ? first : second;
        }
        Instant firstTime = first.getCompletedAt() != null ? first.getCompletedAt() : first.getStartedAt();
        Instant secondTime = second.getCompletedAt() != null ? second.getCompletedAt() : second.getStartedAt();
        if (firstTime == null && secondTime != null) {
            return second;
        }
        if (firstTime != null && secondTime == null) {
            return first;
        }
        if (firstTime != null) {
            int timeCmp = firstTime.compareTo(secondTime);
            if (timeCmp != 0) {
                return timeCmp > 0 ? first : second;
            }
        }
        return first;
    }

    private static double roundStatic(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
