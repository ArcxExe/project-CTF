package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.AvailableTestSummary;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.CompetitionSummary;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.GradeTarget;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.GradingScaleInterval;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.LabsSummary;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.MaterialSummary;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.ScheduleSessionHighlight;
import com.arcx.ctfplatform.academic.schedule.service.ScheduleService;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService.CompetitionAccessStatus;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestStudentAttemptGrant;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class StudentDashboardService {

    public static final int TOTAL_LABS_COUNT = 8;
    public static final int RECENT_MATERIALS_LIMIT = 5;

    private final StudentRepository studentRepository;
    private final GradebookService gradebookService;
    private final GradingService gradingService;
    private final CompetitionRepository competitionRepository;
    private final AttemptRepository attemptRepository;
    private final TestRepository testRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final StudentLabManagementService studentLabManagementService;
    private final CourseMaterialRepository courseMaterialRepository;

    @Autowired(required = false)
    private TestStudentAttemptGrantRepository attemptGrantRepository;

    @Autowired(required = false)
    private ScheduleService scheduleService;

    public void setAttemptGrantRepository(TestStudentAttemptGrantRepository attemptGrantRepository) {
        this.attemptGrantRepository = attemptGrantRepository;
    }

    public void setScheduleService(ScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    @Transactional(readOnly = true)
    public StudentDashboardResponse getDashboard(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("Authentication is required");
        }

        Instant now = Instant.now();
        Optional<Student> studentOpt = studentRepository.findByUserId(user.getId());
        if (studentOpt.isEmpty()) {
            String fallbackName = resolveFallbackName(user);
            List<MaterialSummary> materials = loadRecentMaterials(null, null);
            List<GradeTarget> defaultTargets = buildDefaultGradeTargets(0.0, null);
            return new StudentDashboardResponse(
                    fallbackName,
                    null,
                    "UNLINKED",
                    0.0,
                    null,
                    3,
                    50.0,
                    0.0,
                    StudentScoreCalculator.MAX_LAB_SCORE,
                    0,
                    0.0,
                    List.of(),
                    List.of(),
                    List.of(),
                    new LabsSummary(0, TOTAL_LABS_COUNT, 0),
                    materials,
                    defaultTargets
            );
        }

        Student student = studentOpt.get();
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;
        String groupName = group != null ? group.getName() : null;
        StudentStatus status = student.getStatus() != null ? student.getStatus() : StudentStatus.ACTIVE;
        String bindingStatus = status.name();
        String fullName = student.getFullName();

        List<MaterialSummary> recentMaterials = loadRecentMaterials(flowId, groupId);

        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        if (status == StudentStatus.PENDING_BINDING_VERIFICATION || status == StudentStatus.BLOCKED) {
            List<GradeTarget> defaultTargets = buildDefaultGradeTargets(0.0, null);
            return new StudentDashboardResponse(
                    fullName,
                    groupName,
                    bindingStatus,
                    0.0,
                    null,
                    3,
                    50.0,
                    0.0,
                    curriculum.maxLabScore(),
                    0,
                    0.0,
                    List.of(),
                    List.of(),
                    List.of(),
                    new LabsSummary(0, curriculum.labsCount(), 0),
                    recentMaterials,
                    defaultTargets
            );
        }

        String lookupKey = user.getUsername() != null && !user.getUsername().isBlank()
                ? user.getUsername()
                : user.getEmail();
        Optional<GradebookRowDto> gradebookRowOpt = gradebookService.getMyGradebookRow(lookupKey);

        double totalScore = gradebookRowOpt.map(GradebookRowDto::sScore).orElse(0.0);
        double labScore = gradebookRowOpt.map(GradebookRowDto::totalLab).orElse(0.0);
        double ktScore = gradebookRowOpt.map(GradebookRowDto::totalKt).orElse(0.0);
        int ctfScore = gradebookRowOpt.map(GradebookRowDto::ctfScore).orElse(0);
        Integer currentGrade = gradebookRowOpt.map(GradebookRowDto::grade).orElse(null);
        double rawMaxKt = gradebookRowOpt.map(GradebookRowDto::maxTotalKt).orElse(100.0);
        double ktMax = rawMaxKt > 0.0 ? rawMaxKt : 100.0;
        int ctfNorm = (int) StudentScoreCalculator.sanitizeCtfNorm(
                gradebookRowOpt.map(GradebookRowDto::ctfNorm).orElse(StudentScoreCalculator.DEFAULT_CTF_NORM));
        boolean isEligible = gradebookRowOpt.map(GradebookRowDto::isEligible).orElse(false);
        double lPercent = gradebookRowOpt.map(GradebookRowDto::lPercent).orElse(0.0);
        double kPercent = gradebookRowOpt.map(GradebookRowDto::kPercent).orElse(0.0);
        double cPercent = gradebookRowOpt.map(GradebookRowDto::cPercent).orElse(0.0);
        Integer examScore = gradebookRowOpt.map(GradebookRowDto::examScore).orElse(null);

        List<GradingScale> allValidScales = safeList(gradingService.loadAllValidScales());
        List<GradingScaleInterval> gradingScale = safeList(gradingService.resolveScaleIntervals(flowId, allValidScales))
                .stream()
                .map(i -> new GradingScaleInterval(i.minScore(), i.maxScore(), i.grade()))
                .toList();
        NextGradeTarget nextTarget = computeNextGradeTarget(totalScore, currentGrade, flowId, allValidScales);
        List<GradeTarget> gradeTargets = computeGradeTargets(totalScore, currentGrade, flowId, allValidScales);

        AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, null);
        List<Attempt> studentAttempts = safeList(attemptRepository.findAllByStudentId(student.getId()));
        Map<UUID, Set<UUID>> solvedTaskIdsByCompId = new HashMap<>();
        for (Attempt attempt : studentAttempts) {
            if (attempt != null && attempt.isCorrect() && attempt.getCompetitionId() != null && attempt.getTaskId() != null) {
                solvedTaskIdsByCompId
                        .computeIfAbsent(attempt.getCompetitionId(), ignored -> new HashSet<>())
                        .add(attempt.getTaskId());
            }
        }

        List<Competition> activeStatusComps = safeList(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE));
        List<Competition> visibleActiveComps = activeStatusComps.stream()
                .filter(Objects::nonNull)
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, studentAudience))
                .toList();
        List<Test> publishedTests = safeList(testRepository.findAllByStatus(TestStatus.PUBLISHED));
        List<QuizAttempt> studentQuizAttempts = safeList(quizAttemptRepository.findAllByStudentId(student.getId()));
        Map<UUID, CompetitionAccessStatus> accessByCompId = CompetitionAccessService.evaluateFromData(
                visibleActiveComps, publishedTests, studentQuizAttempts, studentAudience);

        List<CompetitionSummary> activeCompetitions = new ArrayList<>();
        List<CompetitionSummary> upcomingCompetitions = new ArrayList<>();
        for (Competition comp : visibleActiveComps) {
            Set<UUID> mainTaskIds = new HashSet<>();
            if (comp.getTasks() != null) {
                for (CtfTask task : comp.getTasks()) {
                    if (task != null && task.getId() != null && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                        mainTaskIds.add(task.getId());
                    }
                }
            }
            int solvedCount = 0;
            Set<UUID> solvedInComp = solvedTaskIdsByCompId.get(comp.getId());
            if (solvedInComp != null) {
                for (UUID tid : solvedInComp) {
                    if (mainTaskIds.contains(tid)) {
                        solvedCount++;
                    }
                }
            }
            boolean accessLocked = accessByCompId
                    .getOrDefault(comp.getId(), CompetitionAccessStatus.UNLOCKED)
                    .accessLocked();
            CompetitionSummary summary = new CompetitionSummary(
                    comp.getId(),
                    comp.getTitle(),
                    comp.getStartDate(),
                    comp.getEndDate(),
                    comp.getStatus() != null ? comp.getStatus().name() : CompetitionStatus.ACTIVE.name(),
                    solvedCount,
                    mainTaskIds.size(),
                    comp.isTestMode(),
                    accessLocked
            );

            if (comp.getStartDate() != null && now.isBefore(comp.getStartDate())) {
                upcomingCompetitions.add(summary);
            } else if (comp.getEndDate() == null || !now.isAfter(comp.getEndDate())) {
                activeCompetitions.add(summary);
            }
        }

        activeCompetitions.sort(Comparator.comparing(
                CompetitionSummary::endsAt,
                Comparator.nullsLast(Comparator.naturalOrder())
        ));
        upcomingCompetitions.sort(Comparator.comparing(
                CompetitionSummary::startsAt,
                Comparator.nullsLast(Comparator.naturalOrder())
        ));

        List<AvailableTestSummary> availableTests = loadAvailableTests(
                student.getId(), publishedTests, studentQuizAttempts, studentAudience);
        LabsSummary labsSummary = loadLabsSummary(student.getId());

        ScheduleSessionHighlight currentSession = null;
        ScheduleSessionHighlight nextSession = null;
        if (scheduleService != null) {
            ScheduleService.DashboardScheduleHighlights highlights =
                    scheduleService.getDashboardScheduleHighlights(student, now);
            currentSession = highlights.currentSession();
            nextSession = highlights.nextSession();
        }

        return new StudentDashboardResponse(
                fullName,
                groupName,
                bindingStatus,
                totalScore,
                currentGrade,
                nextTarget.nextGrade(),
                nextTarget.pointsToNextGrade(),
                labScore,
                curriculum.maxLabScore(),
                ctfScore,
                ktScore,
                activeCompetitions,
                upcomingCompetitions,
                availableTests,
                labsSummary,
                recentMaterials,
                gradeTargets,
                ktMax,
                ctfNorm,
                isEligible,
                lPercent,
                kPercent,
                cPercent,
                examScore,
                gradingScale,
                currentSession,
                nextSession
        );
    }

    private List<AvailableTestSummary> loadAvailableTests(
            UUID studentId,
            List<Test> publishedTests,
            List<QuizAttempt> studentQuizAttempts,
            AudienceScope.StudentAudience audience
    ) {
        Map<UUID, List<QuizAttempt>> attemptsByTestId = new HashMap<>();
        for (QuizAttempt qa : studentQuizAttempts) {
            if (qa != null && qa.getQuizId() != null) {
                attemptsByTestId.computeIfAbsent(qa.getQuizId(), ignored -> new ArrayList<>()).add(qa);
            }
        }
        Map<UUID, Integer> extraByTestId = (attemptGrantRepository != null && studentId != null)
                ? safeList(attemptGrantRepository.findAllByStudentId(studentId)).stream()
                        .filter(g -> g != null && g.getTestId() != null)
                        .collect(java.util.stream.Collectors.toMap(
                                TestStudentAttemptGrant::getTestId,
                                g -> Math.max(0, g.getExtraAttempts()),
                                Integer::max
                        ))
                : Map.of();

        List<AvailableTestSummary> available = new ArrayList<>();
        for (Test test : publishedTests) {
            if (test == null || !AudienceScope.isTestVisibleToStudent(test, audience)) {
                continue;
            }
            List<QuizAttempt> attempts = attemptsByTestId.getOrDefault(test.getId(), List.of());
            boolean hasPendingReview = attempts.stream()
                    .anyMatch(qa -> qa.getStatus() == QuizAttemptStatus.PENDING_REVIEW);
            if (hasPendingReview) {
                continue;
            }
            boolean inProgress = attempts.stream().anyMatch(qa -> qa.getStatus() == QuizAttemptStatus.IN_PROGRESS);
            long completedCount = attempts.stream()
                    .filter(qa -> qa.getStatus() == QuizAttemptStatus.COMPLETED)
                    .count();
            int baseMax = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;
            int extra = extraByTestId.getOrDefault(test.getId(), 0);
            int remaining = Math.max(0, baseMax + extra - (int) completedCount);
            if (!inProgress && remaining <= 0) {
                continue;
            }
            available.add(new AvailableTestSummary(
                    test.getId(),
                    test.getTitle(),
                    null,
                    remaining,
                    inProgress,
                    test.getTimeLimitMinutes()
            ));
        }

        available.sort(Comparator.comparing(AvailableTestSummary::inProgress).reversed()
                .thenComparing(t -> t.title() != null ? t.title() : ""));
        return available;
    }

    private LabsSummary loadLabsSummary(UUID studentId) {
        StudentLabsOverviewDto overview = studentLabManagementService.getStudentLabsOverviewForStudent(studentId);
        if (overview == null) {
            return new LabsSummary(0, TOTAL_LABS_COUNT, 0);
        }
        int totalCount = (overview.labs() != null && !overview.labs().isEmpty())
                ? overview.labs().size()
                : TOTAL_LABS_COUNT;
        return new LabsSummary(
                overview.acceptedLabsCount(),
                totalCount,
                overview.pendingConfirmationCount()
        );
    }

    private List<MaterialSummary> loadRecentMaterials(UUID flowId, UUID groupId) {
        List<CourseMaterial> materials = safeList(courseMaterialRepository.findVisibleForStudent(flowId, groupId));
        return materials.stream()
                .filter(Objects::nonNull)
                .limit(RECENT_MATERIALS_LIMIT)
                .map(m -> new MaterialSummary(
                        m.getId(),
                        m.getTitle(),
                        formatCategoryName(m.getCategory()),
                        m.getCreatedAt()
                ))
                .toList();
    }

    private NextGradeTarget computeNextGradeTarget(
            double sScore,
            Integer currentGrade,
            UUID flowId,
            List<GradingScale> allValid
    ) {
        int effectiveGrade = currentGrade != null ? currentGrade : 2;
        if (effectiveGrade >= 5) {
            return new NextGradeTarget(null, 0.0);
        }
        int targetGrade = Math.max(3, effectiveGrade + 1);
        double threshold = resolveThresholdForGrade(targetGrade, flowId, allValid);
        double needed = StudentScoreCalculator.roundToTwoDecimals(Math.max(0.0, threshold - sScore));
        return new NextGradeTarget(targetGrade, needed);
    }

    private List<GradeTarget> computeGradeTargets(
            double sScore,
            Integer currentGrade,
            UUID flowId,
            List<GradingScale> allValid
    ) {
        List<GradeTarget> targets = new ArrayList<>(3);
        for (int grade : List.of(3, 4, 5)) {
            double threshold = StudentScoreCalculator.roundToTwoDecimals(
                    resolveThresholdForGrade(grade, flowId, allValid));
            double remaining = StudentScoreCalculator.roundToTwoDecimals(Math.max(0.0, threshold - sScore));
            boolean achieved = currentGrade != null && currentGrade >= grade;
            targets.add(new GradeTarget(grade, threshold, remaining, achieved));
        }
        return targets;
    }

    private List<GradeTarget> buildDefaultGradeTargets(double sScore, Integer currentGrade) {
        return computeGradeTargets(sScore, currentGrade, null, List.of());
    }

    private double resolveThresholdForGrade(int targetGrade, UUID flowId, List<GradingScale> allValid) {
        List<GradingScale> applicable = List.of();
        if (flowId != null) {
            applicable = allValid.stream()
                    .filter(sc -> flowId.equals(sc.getFlowId()))
                    .toList();
        }
        if (applicable.isEmpty()) {
            applicable = allValid.stream()
                    .filter(sc -> sc.getFlowId() == null)
                    .toList();
        }

        if (!applicable.isEmpty()) {
            boolean isFractional = applicable.size() >= 2
                    && applicable.stream().anyMatch(sc -> sc.getGrade() != null && sc.getGrade() >= 4)
                    && applicable.stream().allMatch(sc -> sc.getMaxCoefficient().doubleValue() <= 1.0
                            && sc.getMinCoefficient().doubleValue() >= 0.0);
            double factor = isFractional ? 100.0 : 1.0;

            Optional<Double> customMin = applicable.stream()
                    .filter(sc -> sc.getGrade() != null && sc.getGrade() >= targetGrade)
                    .map(sc -> sc.getMinCoefficient().doubleValue() * factor)
                    .min(Double::compareTo);
            if (customMin.isPresent()) {
                return customMin.get();
            }
        }

        return switch (targetGrade) {
            case 3 -> 50.0;
            case 4 -> 70.0;
            case 5 -> 85.0;
            default -> 100.0;
        };
    }

    private String formatCategoryName(MaterialCategory category) {
        if (category == null) {
            return "Другое";
        }
        return switch (category) {
            case COURSE_OVERVIEW -> "Обзор курса";
            case LECTURE -> "Лекция";
            case LAB -> "Лабораторная работа";
            case OTHER -> "Другое";
        };
    }

    private String resolveFallbackName(User user) {
        if (user.getUsername() != null && !user.getUsername().isBlank()) {
            return user.getUsername();
        }
        if (user.getEmail() != null && !user.getEmail().isBlank()) {
            return user.getEmail();
        }
        return "Студент";
    }

    private <T> List<T> safeList(List<T> input) {
        return input != null ? input : List.of();
    }

    private record NextGradeTarget(Integer nextGrade, Double pointsToNextGrade) {
    }
}
