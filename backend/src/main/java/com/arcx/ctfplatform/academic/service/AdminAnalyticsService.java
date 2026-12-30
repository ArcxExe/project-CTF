package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.attendance.dto.StudentAttendanceRowDto;
import com.arcx.ctfplatform.academic.attendance.service.AttendanceService;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.entity.StudentTaskOpen;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.attempts.repository.StudentTaskOpenRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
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
import com.arcx.ctfplatform.tests.service.QuizAttemptSelector;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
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
    private CompetitionRepository competitionRepository;

    @Autowired(required = false)
    private StudentTaskOpenRepository studentTaskOpenRepository;

    public void setCompetitionRepository(CompetitionRepository competitionRepository) {
        this.competitionRepository = competitionRepository;
    }

    public void setStudentTaskOpenRepository(StudentTaskOpenRepository studentTaskOpenRepository) {
        this.studentTaskOpenRepository = studentTaskOpenRepository;
    }

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setLabScoreService(com.arcx.ctfplatform.students.service.lab.LabScoreService labScoreService) {
        this.labScoreService = labScoreService;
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
            int ctfNorm,
            List<UUID> accessibleCompetitionIds
    ) {
        public StudentAnalytics(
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
            this(
                    id,
                    fullName,
                    fio,
                    pairNumber,
                    groupName,
                    status,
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
                    token,
                    v1,
                    v2,
                    totalScore,
                    totalScore100,
                    sScore,
                    recommendedGrade,
                    numericGrade,
                    attendancePercent,
                    maxKtScore,
                    maxTotalPoints,
                    ctfNorm,
                    Collections.emptyList()
            );
        }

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
                    StudentScoreCalculator.DEFAULT_CTF_NORM,
                    Collections.emptyList()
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
            String date,
            String startedAt,
            String completedAt,
            Long durationSeconds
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
            String date,
            List<UUID> competitionIds,
            List<String> competitionTitles,
            String startedAt,
            String solvedAt,
            Long durationSeconds
    ) {}

    public record CtfCompetitionSummary(
            UUID id,
            String title,
            String status,
            String startDate,
            String endDate,
            int totalTasksCount,
            int maxScore,
            int participatedStudentsCount,
            int solvedStudentsCount,
            double avgScore,
            int totalStudentsCount,
            String visibilityScope,
            List<UUID> targetFlowIds,
            List<String> targetFlowNames,
            List<UUID> targetGroupIds,
            List<String> targetGroupNames
    ) {}

    public record CtfCompetitionStudentTaskAnalytics(
            UUID challengeId,
            String challengeName,
            String category,
            int maxScore,
            boolean solved,
            int scoreAwarded,
            int attemptsCount,
            int incorrectAttempts,
            String startedAt,
            String solvedAt,
            Long durationSeconds
    ) {}

    public record CtfCompetitionStudentAnalytics(
            UUID studentId,
            String studentName,
            String groupName,
            String status,
            int solvedTasksCount,
            int totalTasksCount,
            int scoreAwarded,
            int maxScore,
            double percentage,
            int attemptsCount,
            int incorrectAttempts,
            String startedAt,
            String lastSolvedAt,
            Long durationSeconds,
            List<CtfCompetitionStudentTaskAnalytics> tasks
    ) {}

    public record CtfCompetitionTaskAnalytics(
            UUID challengeId,
            String taskCode,
            String challengeName,
            String category,
            int maxScore,
            int solvedCount,
            int totalStudentsCount,
            double solvePercentage,
            String firstBloodStudentName,
            String firstBloodTime,
            int incorrectAttempts,
            Long avgSolveDurationSeconds
    ) {}

    public record CtfCompetitionAnalyticsResponse(
            List<CtfCompetitionSummary> competitions,
            UUID selectedCompetitionId,
            CtfCompetitionSummary selectedCompetition,
            List<CtfCompetitionStudentAnalytics> students,
            List<CtfCompetitionTaskAnalytics> tasks,
            int totalCompetitionsCount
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
        Map<AudienceScope.StudentAudience, KtScoreCalculator.KtMaxProfile> ktMaxProfilesByAudience =
                KtScoreCalculator.computeMaxProfilesByAudience(
                        allStudents,
                        groupMap,
                        allTests,
                        allQuizAttempts,
                        questionPointsByTestId
                );
        KtScoreCalculator.KtMaxProfile defaultKtMaxProfile =
                ktMaxProfilesByAudience.get(AudienceScope.StudentAudience.NONE);
        KtScoreCalculator.KtMaxProfile summaryKtMaxProfile = flowId != null
                ? ktMaxProfilesByAudience.getOrDefault(new AudienceScope.StudentAudience(flowId, null), defaultKtMaxProfile)
                : (groupId != null && groupMap.get(groupId) != null
                        ? ktMaxProfilesByAudience.getOrDefault(
                                new AudienceScope.StudentAudience(groupMap.get(groupId).getStreamId(), groupId),
                                defaultKtMaxProfile)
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

        List<StudentAnalytics> studentAnalyticsList = new ArrayList<>();
        List<Competition> allCompetitions = competitionRepository != null
                ? sortCompetitions(competitionRepository.findAll())
                : Collections.emptyList();

        for (Student s : students) {
            int studentCtfNorm = AcademicGroup.resolveStudentCtfNorm(s, groupMap);
            double effectiveCtfNorm = StudentScoreCalculator.sanitizeCtfNorm(studentCtfNorm);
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

            AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(s, groupMap);
            KtScoreCalculator.KtMaxProfile studentKtMaxProfile = ktMaxProfilesByAudience.getOrDefault(
                    studentAudience,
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
                numericGrade = (entry != null && entry.recommendedGrade() != null)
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

            AcademicGroup sGroup = s.getGroupId() != null
                    ? groupMap.getOrDefault(s.getGroupId(), s.getAcademicGroup())
                    : s.getAcademicGroup();
            String groupName = entry != null && entry.groupName() != null
                    ? entry.groupName()
                    : (sGroup != null ? sGroup.getName() : "Без группы");

            AudienceScope.StudentAudience analyticsAudience = resolveAnalyticsAudience(s, groupMap);
            List<UUID> accessibleCompetitionIds = allCompetitions.isEmpty()
                    ? Collections.emptyList()
                    : allCompetitions.stream()
                            .filter(comp -> AudienceScope.isCompetitionVisibleToStudent(comp, analyticsAudience))
                            .map(Competition::getId)
                            .filter(java.util.Objects::nonNull)
                            .toList();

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
                    studentCtfNorm,
                    accessibleCompetitionIds
            ));
        }

        int summaryCtfNorm;
        if (groupId != null) {
            summaryCtfNorm = AcademicGroup.resolveCtfNorm(groupMap.get(groupId));
        } else {
            summaryCtfNorm = studentAnalyticsList.stream()
                    .mapToInt(StudentAnalytics::ctfNorm)
                    .min()
                    .orElseGet(() -> {
                        if (flowId != null) {
                            return groupMap.values().stream()
                                    .filter(g -> g != null && flowId.equals(g.getStreamId()))
                                    .mapToInt(AcademicGroup::resolveCtfNorm)
                                    .min()
                                    .orElse(StudentScoreCalculator.DEFAULT_CTF_NORM);
                        }
                        return StudentScoreCalculator.DEFAULT_CTF_NORM;
                    });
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
                summaryCtfNorm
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
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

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

        Instant now = Instant.now();
        List<StudentTestAnalytics> result = new ArrayList<>();

        for (Student s : students) {
            List<QuizAttempt> studentAttempts = attemptsByStudent.getOrDefault(s.getId(), Collections.emptyList());
            Map<UUID, QuizAttempt> attemptByQuiz = studentAttempts.stream()
                    .collect(Collectors.toMap(
                            QuizAttempt::getQuizId,
                            qa -> qa,
                            AdminAnalyticsService::selectPreferredAttempt
                    ));

            String studentName = resolveStudentName(s);
            String groupName = resolveGroupName(s, groupMap);

            for (Test t : publishedTests) {
                QuizAttempt attempt = attemptByQuiz.get(t.getId());
                String status = "NOT_STARTED";
                int score = 0;
                int maxScore = questionPointsByTestId.getOrDefault(t.getId(), 0);
                double percentage = 0.0;
                String date = "-";
                String startedAt = "-";
                String completedAt = "-";
                Long durationSeconds = null;

                if (attempt != null) {
                    status = attempt.getStatus().name();
                    boolean isPendingReview = attempt.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.PENDING_REVIEW;
                    score = isPendingReview ? 0 : (attempt.getScore() != null ? (int) Math.round(attempt.getScore()) : 0);
                    if (!isPendingReview && maxScore > 0) {
                        percentage = roundStatic(Math.max(0.0, Math.min((score / (double) maxScore) * 100.0, 100.0)));
                    }
                    Instant started = attempt.getStartedAt();
                    Instant completed = attempt.getCompletedAt();
                    if (started != null) {
                        startedAt = started.toString();
                    }
                    if (completed != null) {
                        completedAt = completed.toString();
                    }
                    Instant time = completed != null ? completed : started;
                    if (time != null) {
                        date = time.toString();
                    }
                    if ((attempt.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED
                            || isPendingReview)
                            && started != null && completed != null) {
                        durationSeconds = Math.max(0L, Duration.between(started, completed).getSeconds());
                    } else if (attempt.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.IN_PROGRESS
                            && started != null) {
                        durationSeconds = Math.max(0L, Duration.between(started, now).getSeconds());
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
                        date,
                        startedAt,
                        completedAt,
                        durationSeconds
                ));
            }
        }

        return result;
    }

    @Transactional(readOnly = true)
    public List<StudentChallengeAnalytics> getStudentChallengeAnalytics(UUID groupId, UUID flowId) {
        List<Student> students = filterStudents(studentRepository.findAll(), groupId, flowId);
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

        List<CtfTask> tasks = ctfTaskRepository.findAll();
        List<Attempt> allAttempts = attemptRepository.findAll();

        Map<UUID, List<Attempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));

        List<Competition> competitions = sortCompetitions(
                competitionRepository != null ? competitionRepository.findAll() : Collections.emptyList()
        );
        Map<UUID, List<Competition>> competitionsByTaskId = new HashMap<>();
        for (Competition comp : competitions) {
            if (comp == null || comp.getTasks() == null) {
                continue;
            }
            for (CtfTask t : comp.getTasks()) {
                if (t != null && t.getId() != null) {
                    competitionsByTaskId.computeIfAbsent(t.getId(), k -> new ArrayList<>()).add(comp);
                }
            }
        }

        Map<UUID, Map<UUID, Instant>> taskOpensByStudent = loadTaskOpensByStudent(students);

        List<StudentChallengeAnalytics> result = new ArrayList<>();

        for (Student s : students) {
            String studentName = resolveStudentName(s);
            String groupName = resolveGroupName(s, groupMap);
            AudienceScope.StudentAudience analyticsAudience = resolveAnalyticsAudience(s, groupMap);
            List<Competition> visibleComps = competitions.stream()
                    .filter(comp -> AudienceScope.isCompetitionVisibleToStudent(comp, analyticsAudience))
                    .toList();
            Map<UUID, List<Competition>> visibleCompsByTaskId = new HashMap<>();
            for (Competition comp : visibleComps) {
                if (comp == null || comp.getTasks() == null) {
                    continue;
                }
                for (CtfTask t : comp.getTasks()) {
                    if (t != null && t.getId() != null) {
                        visibleCompsByTaskId.computeIfAbsent(t.getId(), k -> new ArrayList<>()).add(comp);
                    }
                }
            }

            List<Attempt> studentAttempts = attemptsByStudent.getOrDefault(s.getId(), Collections.emptyList());
            Map<UUID, List<Attempt>> attemptsByTask = studentAttempts.stream()
                    .collect(Collectors.groupingBy(Attempt::getTaskId));
            Map<UUID, Instant> studentOpens = taskOpensByStudent.getOrDefault(s.getId(), Collections.emptyMap());

            for (CtfTask task : tasks) {
                List<Attempt> taskAttempts = attemptsByTask.getOrDefault(task.getId(), Collections.emptyList());
                if ("RESERVE".equalsIgnoreCase(task.getPool()) && taskAttempts.isEmpty()) {
                    continue;
                }

                List<Competition> allTaskComps = competitionsByTaskId.getOrDefault(task.getId(), Collections.emptyList());
                List<Competition> visibleTaskComps = visibleCompsByTaskId.getOrDefault(task.getId(), Collections.emptyList());
                if (!competitions.isEmpty() && !allTaskComps.isEmpty() && visibleTaskComps.isEmpty() && taskAttempts.isEmpty()) {
                    continue;
                }

                boolean solved = false;
                int scoreAwarded = 0;
                int attemptsCount = taskAttempts.size();
                String date = "-";
                Instant solvedAtInstant = null;

                Instant firstAttemptAt = taskAttempts.stream()
                        .map(Attempt::getSubmittedAt)
                        .filter(java.util.Objects::nonNull)
                        .min(Comparator.naturalOrder())
                        .orElse(null);
                Instant latestAttemptAt = taskAttempts.stream()
                        .map(Attempt::getSubmittedAt)
                        .filter(java.util.Objects::nonNull)
                        .max(Comparator.naturalOrder())
                        .orElse(null);

                Optional<Attempt> correctAttemptOpt = taskAttempts.stream()
                        .filter(Attempt::isCorrect)
                        .filter(a -> a.getSubmittedAt() != null)
                        .min(Comparator.comparing(Attempt::getSubmittedAt));

                if (correctAttemptOpt.isPresent()) {
                    solved = true;
                    Attempt correct = correctAttemptOpt.get();
                    scoreAwarded = correct.getScoreAwarded() != null ? correct.getScoreAwarded() : 0;
                    solvedAtInstant = correct.getSubmittedAt();
                    date = solvedAtInstant.toString();
                } else {
                    Optional<Attempt> anyCorrectWithoutTime = taskAttempts.stream()
                            .filter(Attempt::isCorrect)
                            .findFirst();
                    if (anyCorrectWithoutTime.isPresent()) {
                        solved = true;
                        scoreAwarded = anyCorrectWithoutTime.get().getScoreAwarded() != null
                                ? anyCorrectWithoutTime.get().getScoreAwarded()
                                : 0;
                    } else if (latestAttemptAt != null) {
                        date = latestAttemptAt.toString();
                    }
                }

                List<Competition> taskComps;
                if (!visibleTaskComps.isEmpty()) {
                    taskComps = visibleTaskComps;
                } else if (!taskAttempts.isEmpty()) {
                    Set<UUID> attemptCompIds = taskAttempts.stream()
                            .map(Attempt::getCompetitionId)
                            .filter(java.util.Objects::nonNull)
                            .collect(Collectors.toSet());
                    List<Competition> matchedAttemptComps = allTaskComps.stream()
                            .filter(c -> c.getId() != null && attemptCompIds.contains(c.getId()))
                            .toList();
                    taskComps = !matchedAttemptComps.isEmpty() ? matchedAttemptComps : allTaskComps;
                } else {
                    taskComps = allTaskComps;
                }
                List<UUID> compIds = taskComps.stream().map(Competition::getId).toList();
                List<String> compTitles = taskComps.stream().map(Competition::getTitle).toList();

                Instant endRef = solvedAtInstant != null ? solvedAtInstant : latestAttemptAt;
                Instant earliestCompStartDate = taskComps.stream()
                        .map(Competition::getStartDate)
                        .filter(java.util.Objects::nonNull)
                        .filter(sd -> endRef == null || !sd.isAfter(endRef))
                        .min(Comparator.naturalOrder())
                        .orElse(null);

                Instant openAt = studentOpens.get(task.getId());
                Instant startedAtInstant = resolveTaskStartTime(openAt, firstAttemptAt, endRef, earliestCompStartDate);
                String startedAt = startedAtInstant != null ? startedAtInstant.toString() : "-";
                String solvedAt = solvedAtInstant != null ? solvedAtInstant.toString() : "-";
                Long durationSeconds = (solved && startedAtInstant != null && solvedAtInstant != null)
                        ? Math.max(0L, Duration.between(startedAtInstant, solvedAtInstant).getSeconds())
                        : null;

                result.add(new StudentChallengeAnalytics(
                        s.getId(),
                        studentName,
                        groupName,
                        task.getId(),
                        task.getTitle(),
                        task.getCategory(),
                        resolveTaskMaxScore(task),
                        solved,
                        scoreAwarded,
                        attemptsCount,
                        date,
                        compIds,
                        compTitles,
                        startedAt,
                        solvedAt,
                        durationSeconds
                ));
            }
        }

        return result;
    }

    @Transactional(readOnly = true)
    public CtfCompetitionAnalyticsResponse getCtfCompetitionAnalytics(UUID competitionId, UUID groupId, UUID flowId) {
        List<Student> students = filterStudents(studentRepository.findAll(), groupId, flowId);
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

        List<Competition> allCompetitions = sortCompetitions(
                competitionRepository != null ? competitionRepository.findAll() : Collections.emptyList()
        );
        if (allCompetitions.isEmpty()) {
            return new CtfCompetitionAnalyticsResponse(List.of(), null, null, List.of(), List.of(), 0);
        }

        List<Competition> scopedCompetitions = (groupId == null && flowId == null)
                ? allCompetitions
                : sortScopedCompetitions(
                        allCompetitions.stream()
                                .filter(c -> isCompetitionMatchingScope(c, groupId, flowId, groupMap))
                                .toList(),
                        groupId,
                        flowId
                );
        if (scopedCompetitions.isEmpty()) {
            return new CtfCompetitionAnalyticsResponse(
                    List.of(), null, null, List.of(), List.of(), allCompetitions.size()
            );
        }

        List<Attempt> allAttempts = attemptRepository.findAll();
        Map<UUID, List<Attempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));
        Map<UUID, Map<UUID, Instant>> taskOpensByStudent = loadTaskOpensByStudent(students);

        Competition selectedComp = null;
        if (competitionId != null) {
            selectedComp = scopedCompetitions.stream()
                    .filter(c -> competitionId.equals(c.getId()))
                    .findFirst()
                    .orElse(null);
        }
        if (selectedComp == null) {
            selectedComp = scopedCompetitions.get(0);
        }

        Instant now = Instant.now();
        List<CtfCompetitionSummary> summaries = new ArrayList<>();
        CtfCompetitionSummary selectedSummary = null;
        List<CtfCompetitionStudentAnalytics> selectedStudents = List.of();
        List<CtfCompetitionTaskAnalytics> selectedTasks = List.of();

        for (Competition comp : scopedCompetitions) {
            boolean competitionEnded = isCompetitionEnded(comp, now);
            List<CtfTask> compTasks = getActiveCompetitionTasks(comp);
            int maxScore = compTasks.stream().mapToInt(AdminAnalyticsService::resolveTaskMaxScore).sum();
            boolean isSelected = comp.getId() != null && comp.getId().equals(selectedComp.getId());
            List<Student> compStudents = students.stream()
                    .filter(s -> AudienceScope.isCompetitionVisibleToStudent(
                            comp,
                            AudienceScope.resolveFromStudent(s, groupMap)
                    ))
                    .toList();

            int participatedCount = 0;
            int solvedStudentsCount = 0;
            double scoreSum = 0.0;

            List<CtfCompetitionStudentAnalytics> compStudentRows = isSelected ? new ArrayList<>() : null;
            Map<UUID, List<Long>> solveDurationsByTask = isSelected ? new HashMap<>() : null;

            for (Student s : compStudents) {
                Map<UUID, List<Attempt>> attemptsByTask = attemptsByStudent
                        .getOrDefault(s.getId(), Collections.emptyList())
                        .stream()
                        .filter(a -> attemptBelongsToCompetition(a, comp))
                        .collect(Collectors.groupingBy(Attempt::getTaskId));
                Map<UUID, Instant> studentOpens = taskOpensByStudent.getOrDefault(s.getId(), Collections.emptyMap());

                int solvedTasksCount = 0;
                int studentScoreAwarded = 0;
                int studentAttemptsCount = 0;
                int studentIncorrectCount = 0;
                Instant earliestValidOpen = null;
                Instant earliestAttemptAt = null;
                Instant lastSolvedAt = null;
                Instant latestAttemptAt = null;

                List<CtfCompetitionStudentTaskAnalytics> taskBreakdown = isSelected ? new ArrayList<>() : null;

                for (CtfTask task : compTasks) {
                    List<Attempt> taskAttempts = attemptsByTask.getOrDefault(task.getId(), Collections.emptyList());
                    int taskAttemptsCount = taskAttempts.size();
                    int taskIncorrect = (int) taskAttempts.stream().filter(a -> !a.isCorrect()).count();
                    studentAttemptsCount += taskAttemptsCount;
                    studentIncorrectCount += taskIncorrect;

                    Instant firstTaskAttempt = taskAttempts.stream()
                            .map(Attempt::getSubmittedAt)
                            .filter(java.util.Objects::nonNull)
                            .min(Comparator.naturalOrder())
                            .orElse(null);
                    Instant lastTaskAttempt = taskAttempts.stream()
                            .map(Attempt::getSubmittedAt)
                            .filter(java.util.Objects::nonNull)
                            .max(Comparator.naturalOrder())
                            .orElse(null);

                    if (firstTaskAttempt != null && (earliestAttemptAt == null || firstTaskAttempt.isBefore(earliestAttemptAt))) {
                        earliestAttemptAt = firstTaskAttempt;
                    }
                    if (lastTaskAttempt != null && (latestAttemptAt == null || lastTaskAttempt.isAfter(latestAttemptAt))) {
                        latestAttemptAt = lastTaskAttempt;
                    }

                    Optional<Attempt> correctOpt = taskAttempts.stream()
                            .filter(Attempt::isCorrect)
                            .filter(a -> a.getSubmittedAt() != null)
                            .min(Comparator.comparing(Attempt::getSubmittedAt));

                    boolean solved = false;
                    int taskScoreAwarded = 0;
                    Instant taskSolvedAt = null;
                    if (correctOpt.isPresent()) {
                        solved = true;
                        Attempt correct = correctOpt.get();
                        taskScoreAwarded = correct.getScoreAwarded() != null ? correct.getScoreAwarded() : 0;
                        taskSolvedAt = correct.getSubmittedAt();
                    } else {
                        Optional<Attempt> correctNoTime = taskAttempts.stream().filter(Attempt::isCorrect).findFirst();
                        if (correctNoTime.isPresent()) {
                            solved = true;
                            taskScoreAwarded = correctNoTime.get().getScoreAwarded() != null
                                    ? correctNoTime.get().getScoreAwarded()
                                    : 0;
                        }
                    }

                    if (solved) {
                        solvedTasksCount++;
                        studentScoreAwarded += taskScoreAwarded;
                        if (taskSolvedAt != null && (lastSolvedAt == null || taskSolvedAt.isAfter(lastSolvedAt))) {
                            lastSolvedAt = taskSolvedAt;
                        }
                    }

                    Instant openAt = studentOpens.get(task.getId());
                    Instant taskEndRef = taskSolvedAt != null ? taskSolvedAt : lastTaskAttempt;
                    if (openAt != null
                            && (firstTaskAttempt == null || !openAt.isAfter(firstTaskAttempt))
                            && (taskEndRef == null || !openAt.isAfter(taskEndRef))) {
                        if (earliestValidOpen == null || openAt.isBefore(earliestValidOpen)) {
                            earliestValidOpen = openAt;
                        }
                    }

                    if (isSelected) {
                        Instant taskStartedAt = resolveTaskStartTime(
                                openAt,
                                firstTaskAttempt,
                                taskEndRef,
                                comp.getStartDate()
                        );
                        Long taskDuration = (solved && taskStartedAt != null && taskSolvedAt != null)
                                ? Math.max(0L, Duration.between(taskStartedAt, taskSolvedAt).getSeconds())
                                : null;
                        if (taskDuration != null) {
                            solveDurationsByTask.computeIfAbsent(task.getId(), k -> new ArrayList<>()).add(taskDuration);
                        }
                        taskBreakdown.add(new CtfCompetitionStudentTaskAnalytics(
                                task.getId(),
                                task.getTitle(),
                                task.getCategory(),
                                resolveTaskMaxScore(task),
                                solved,
                                taskScoreAwarded,
                                taskAttemptsCount,
                                taskIncorrect,
                                taskStartedAt != null ? taskStartedAt.toString() : "-",
                                taskSolvedAt != null ? taskSolvedAt.toString() : "-",
                                taskDuration
                        ));
                    }
                }

                if (studentAttemptsCount > 0 || earliestValidOpen != null) {
                    participatedCount++;
                }
                if (solvedTasksCount > 0) {
                    solvedStudentsCount++;
                }
                scoreSum += studentScoreAwarded;

                if (isSelected) {
                    Instant lastActivity = lastSolvedAt != null ? lastSolvedAt : latestAttemptAt;
                    Instant compStartedAt = null;
                    if (earliestValidOpen != null) {
                        compStartedAt = earliestValidOpen;
                    } else if (comp.getStartDate() != null
                            && lastActivity != null
                            && !comp.getStartDate().isAfter(lastActivity)) {
                        compStartedAt = comp.getStartDate();
                    } else if (earliestAttemptAt != null) {
                        compStartedAt = earliestAttemptAt;
                    }

                    Long compDuration = (solvedTasksCount > 0 && compStartedAt != null && lastSolvedAt != null)
                            ? Math.max(0L, Duration.between(compStartedAt, lastSolvedAt).getSeconds())
                            : null;

                    String compStatus;
                    if (!compTasks.isEmpty() && solvedTasksCount >= compTasks.size()) {
                        compStatus = "COMPLETED";
                    } else if (solvedTasksCount > 0) {
                        compStatus = "PARTIAL";
                    } else if (studentAttemptsCount > 0 || compStartedAt != null) {
                        compStatus = competitionEnded ? "TIME_EXPIRED" : "IN_PROGRESS";
                    } else {
                        compStatus = "NOT_STARTED";
                    }

                    double pct = maxScore > 0
                            ? roundStatic(Math.min(100.0, (studentScoreAwarded * 100.0) / maxScore))
                            : 0.0;

                    compStudentRows.add(new CtfCompetitionStudentAnalytics(
                            s.getId(),
                            resolveStudentName(s),
                            resolveGroupName(s, groupMap),
                            compStatus,
                            solvedTasksCount,
                            compTasks.size(),
                            studentScoreAwarded,
                            maxScore,
                            pct,
                            studentAttemptsCount,
                            studentIncorrectCount,
                            compStartedAt != null ? compStartedAt.toString() : "-",
                            lastSolvedAt != null ? lastSolvedAt.toString() : "-",
                            compDuration,
                            taskBreakdown
                    ));
                }
            }

            double avgScore = compStudents.isEmpty() ? 0.0 : roundStatic(scoreSum / compStudents.size());
            Set<AcademicFlow> targetFlows = safeTargetFlows(comp);
            Set<AcademicGroup> targetGroups = safeTargetGroups(comp);
            CtfCompetitionSummary summary = new CtfCompetitionSummary(
                    comp.getId(),
                    comp.getTitle(),
                    comp.getStatus() != null ? comp.getStatus().name() : CompetitionStatus.DRAFT.name(),
                    comp.getStartDate() != null ? comp.getStartDate().toString() : null,
                    comp.getEndDate() != null ? comp.getEndDate().toString() : null,
                    compTasks.size(),
                    maxScore,
                    participatedCount,
                    solvedStudentsCount,
                    avgScore,
                    compStudents.size(),
                    comp.getVisibilityScope() != null ? comp.getVisibilityScope().name() : VisibilityScope.ALL.name(),
                    AudienceScope.extractFlowIds(targetFlows),
                    AudienceScope.extractFlowNames(targetFlows),
                    AudienceScope.extractGroupIds(targetGroups),
                    AudienceScope.extractGroupNames(targetGroups)
            );
            summaries.add(summary);

            if (isSelected) {
                selectedSummary = summary;
                compStudentRows.sort(
                        Comparator.comparingInt(CtfCompetitionStudentAnalytics::scoreAwarded).reversed()
                                .thenComparing(Comparator.comparingInt(CtfCompetitionStudentAnalytics::solvedTasksCount).reversed())
                                .thenComparing(CtfCompetitionStudentAnalytics::durationSeconds, Comparator.nullsLast(Comparator.naturalOrder()))
                                .thenComparing(CtfCompetitionStudentAnalytics::studentName)
                );
                selectedStudents = compStudentRows;

                Map<UUID, Student> studentMap = compStudents.stream()
                        .collect(Collectors.toMap(Student::getId, st -> st, (a, b) -> a));
                Set<UUID> studentIdSet = studentMap.keySet();
                Map<UUID, List<Attempt>> attemptsByTask = allAttempts.stream()
                        .filter(a -> studentIdSet.contains(a.getStudentId()))
                        .filter(a -> attemptBelongsToCompetition(a, comp))
                        .collect(Collectors.groupingBy(Attempt::getTaskId));

                List<CtfCompetitionTaskAnalytics> taskRows = new ArrayList<>();
                for (CtfTask task : compTasks) {
                    List<Attempt> filtered = attemptsByTask.getOrDefault(task.getId(), Collections.emptyList());
                    List<Attempt> correctAttempts = filtered.stream()
                            .filter(Attempt::isCorrect)
                            .sorted(Comparator.comparing(Attempt::getSubmittedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                            .toList();

                    int solvedCount = (int) correctAttempts.stream().map(Attempt::getStudentId).distinct().count();
                    double solvePct = compStudents.isEmpty() ? 0.0 : roundStatic(((double) solvedCount / compStudents.size()) * 100.0);
                    String fbStudent = "-";
                    String fbTime = "-";
                    if (!correctAttempts.isEmpty()) {
                        Attempt fb = correctAttempts.get(0);
                        Student fbStu = studentMap.get(fb.getStudentId());
                        if (fbStu != null) {
                            fbStudent = resolveStudentName(fbStu);
                            if (fb.getSubmittedAt() != null) {
                                fbTime = fb.getSubmittedAt().toString();
                            }
                        }
                    }
                    int incorrect = (int) filtered.stream().filter(a -> !a.isCorrect()).count();
                    List<Long> durations = solveDurationsByTask.getOrDefault(task.getId(), Collections.emptyList());
                    Long avgDuration = durations.isEmpty()
                            ? null
                            : Math.round(durations.stream().mapToLong(Long::longValue).average().orElse(0.0));

                    taskRows.add(new CtfCompetitionTaskAnalytics(
                            task.getId(),
                            task.getTaskCode(),
                            task.getTitle(),
                            task.getCategory(),
                            resolveTaskMaxScore(task),
                            solvedCount,
                            compStudents.size(),
                            solvePct,
                            fbStudent,
                            fbTime,
                            incorrect,
                            avgDuration
                    ));
                }
                selectedTasks = taskRows;
            }
        }

        return new CtfCompetitionAnalyticsResponse(
                summaries,
                selectedComp.getId(),
                selectedSummary,
                selectedStudents,
                selectedTasks,
                allCompetitions.size()
        );
    }

    private static Set<AcademicFlow> safeTargetFlows(Competition comp) {
        if (comp == null) {
            return Collections.emptySet();
        }
        try {
            Set<AcademicFlow> flows = comp.getTargetFlows();
            return flows != null ? flows : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static Set<AcademicGroup> safeTargetGroups(Competition comp) {
        if (comp == null) {
            return Collections.emptySet();
        }
        try {
            Set<AcademicGroup> groups = comp.getTargetGroups();
            return groups != null ? groups : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static boolean isCompetitionMatchingScope(
            Competition comp,
            UUID groupId,
            UUID flowId,
            Map<UUID, AcademicGroup> groupMap
    ) {
        if (groupId == null && flowId == null) {
            return true;
        }
        if (groupId != null) {
            AcademicGroup group = groupMap != null ? groupMap.get(groupId) : null;
            UUID resolvedFlowId = group != null ? group.getStreamId() : flowId;
            return AudienceScope.isCompetitionVisibleToStudent(
                    comp,
                    new AudienceScope.StudentAudience(resolvedFlowId, groupId)
            );
        }
        if (comp.getVisibilityScope() == null || comp.getVisibilityScope() == VisibilityScope.ALL) {
            return true;
        }
        for (AcademicFlow f : safeTargetFlows(comp)) {
            if (f != null && flowId.equals(f.getId())) {
                return true;
            }
        }
        for (AcademicGroup tg : safeTargetGroups(comp)) {
            if (tg == null) {
                continue;
            }
            UUID tgStreamId = tg.getStreamId();
            if (tgStreamId == null && groupMap != null && tg.getId() != null) {
                AcademicGroup fullGroup = groupMap.get(tg.getId());
                if (fullGroup != null) {
                    tgStreamId = fullGroup.getStreamId();
                }
            }
            if (flowId.equals(tgStreamId)) {
                return true;
            }
        }
        return false;
    }

    private static int scopeSpecificityRank(Competition comp, UUID groupId, UUID flowId) {
        if (comp == null || comp.getVisibilityScope() == null || comp.getVisibilityScope() == VisibilityScope.ALL) {
            return 2;
        }
        if (groupId != null) {
            for (AcademicGroup tg : safeTargetGroups(comp)) {
                if (tg != null && groupId.equals(tg.getId())) {
                    return 0;
                }
            }
            return 1;
        }
        if (flowId != null) {
            return 0;
        }
        return 2;
    }

    private List<Competition> sortScopedCompetitions(
            List<Competition> competitions,
            UUID groupId,
            UUID flowId
    ) {
        if (groupId == null && flowId == null) {
            return sortCompetitions(competitions);
        }
        if (competitions == null || competitions.isEmpty()) {
            return Collections.emptyList();
        }
        return competitions.stream()
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator
                        .comparingInt((Competition c) -> c.getStatus() == CompetitionStatus.DRAFT ? 1 : 0)
                        .thenComparingInt(c -> scopeSpecificityRank(c, groupId, flowId))
                        .thenComparingInt(c -> c.getStatus() == CompetitionStatus.ACTIVE ? 0 : 1)
                        .thenComparing(Competition::getStartDate, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Competition::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Competition::getTitle, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    private static boolean attemptBelongsToCompetition(Attempt attempt, Competition comp) {
        if (attempt == null || comp == null || comp.getId() == null) {
            return false;
        }
        if (attempt.getCompetitionId() != null) {
            return comp.getId().equals(attempt.getCompetitionId());
        }
        return !comp.isTestMode();
    }

    private Map<UUID, Map<UUID, Instant>> loadTaskOpensByStudent(List<Student> students) {
        if (studentTaskOpenRepository == null || students.isEmpty()) {
            return Collections.emptyMap();
        }
        List<UUID> studentIds = students.stream()
                .map(Student::getId)
                .filter(java.util.Objects::nonNull)
                .toList();
        if (studentIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<StudentTaskOpen> opens = studentTaskOpenRepository.findAllByStudentIdIn(studentIds);
        if (opens == null || opens.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, Map<UUID, Instant>> result = new HashMap<>();
        for (StudentTaskOpen open : opens) {
            if (open != null && open.getStudentId() != null && open.getTaskId() != null && open.getFirstOpenedAt() != null) {
                result.computeIfAbsent(open.getStudentId(), k -> new HashMap<>())
                        .merge(open.getTaskId(), open.getFirstOpenedAt(), (a, b) -> a.isBefore(b) ? a : b);
            }
        }
        return result;
    }

    private static boolean isCompetitionEnded(Competition comp, Instant now) {
        if (comp == null) {
            return false;
        }
        if (comp.getStatus() == CompetitionStatus.COMPLETED) {
            return true;
        }
        return comp.getEndDate() != null && now.isAfter(comp.getEndDate());
    }

    private static List<Competition> sortCompetitions(List<Competition> competitions) {
        if (competitions == null || competitions.isEmpty()) {
            return Collections.emptyList();
        }
        return competitions.stream()
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator
                        .comparing((Competition c) -> c.getStatus() == CompetitionStatus.ACTIVE ? 0 : 1)
                        .thenComparing(Competition::getStartDate, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Competition::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Competition::getTitle, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    private static List<CtfTask> getActiveCompetitionTasks(Competition competition) {
        if (competition == null || competition.getTasks() == null) {
            return Collections.emptyList();
        }
        return competition.getTasks().stream()
                .filter(t -> t != null && t.getId() != null && !"RESERVE".equalsIgnoreCase(t.getPool()))
                .toList();
    }

    private static int resolveTaskMaxScore(CtfTask task) {
        if (task == null) {
            return 0;
        }
        if (task.getMaxScore() != null && task.getMaxScore() > 0) {
            return task.getMaxScore();
        }
        return task.getBaseScore() != null ? task.getBaseScore() : 0;
    }

    private static Instant resolveTaskStartTime(
            Instant firstOpenedAt,
            Instant firstAttemptAt,
            Instant endTime,
            Instant competitionStartDate
    ) {
        if (firstOpenedAt != null
                && (firstAttemptAt == null || !firstOpenedAt.isAfter(firstAttemptAt))
                && (endTime == null || !firstOpenedAt.isAfter(endTime))) {
            return firstOpenedAt;
        }
        if (competitionStartDate != null && endTime != null && !competitionStartDate.isAfter(endTime)) {
            return competitionStartDate;
        }
        if (firstAttemptAt != null && endTime != null && firstAttemptAt.isBefore(endTime)) {
            return firstAttemptAt;
        }
        return null;
    }

    private static String resolveStudentName(Student s) {
        String name = s.getFullName();
        if (name == null || name.isBlank()) {
            String first = s.getFirstName() != null ? s.getFirstName() : "";
            String last = s.getLastName() != null ? s.getLastName() : "";
            name = (first + " " + last).trim();
        }
        return name.isEmpty() ? "—" : name;
    }

    private static AudienceScope.StudentAudience resolveAnalyticsAudience(Student s, Map<UUID, AcademicGroup> groupMap) {
        if (s == null) {
            return AudienceScope.StudentAudience.NONE;
        }
        AcademicGroup group = null;
        if (s.getGroupId() != null && groupMap != null && groupMap.containsKey(s.getGroupId())) {
            group = groupMap.get(s.getGroupId());
        } else {
            group = s.getAcademicGroup();
        }
        UUID groupId = group != null ? group.getId() : s.getGroupId();
        UUID flowId = group != null ? group.getStreamId() : null;
        return new AudienceScope.StudentAudience(flowId, groupId);
    }

    private static String resolveGroupName(Student s, Map<UUID, AcademicGroup> groupMap) {
        if (s.getGroupId() != null && groupMap != null && groupMap.containsKey(s.getGroupId())) {
            return groupMap.get(s.getGroupId()).getName();
        }
        return s.getAcademicGroup() != null ? s.getAcademicGroup().getName() : "Без группы";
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
        int firstRank = attemptStatusRank(first.getStatus());
        int secondRank = attemptStatusRank(second.getStatus());
        if (firstRank != secondRank) {
            return firstRank > secondRank ? first : second;
        }
        return QuizAttemptSelector.LATEST_ATTEMPT_COMPARATOR.compare(first, second) >= 0 ? first : second;
    }

    private static int attemptStatusRank(com.arcx.ctfplatform.tests.entity.QuizAttemptStatus status) {
        if (status == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED) {
            return 2;
        }
        if (status == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.PENDING_REVIEW) {
            return 1;
        }
        return 0;
    }

    private static double roundStatic(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
