package com.arcx.ctfplatform.tests.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.dto.ChallengeSubmitResponse;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.attempts.service.AttemptService;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.tests.dto.QuizOptionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizQuestionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizQuestionWithOptionsAdminResponse;
import com.arcx.ctfplatform.tests.dto.TestRequest;
import com.arcx.ctfplatform.tests.dto.TestResponse;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestStudentAttemptGrant;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

@Service
public class TestService {

    private final TestRepository testRepository;
    private final CtfTaskRepository ctfTaskRepository;
    private final AttemptService attemptService;
    private final IMapping<Test, TestResponse> testMapper;
    private final IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper;
    private final LeaderboardService leaderboardService;

    private QuizQuestionRepository quizQuestionRepository;
    private QuizOptionRepository quizOptionRepository;
    private QuizAttemptRepository quizAttemptRepository;
    private StudentRepository studentRepository;
    private CompetitionRepository competitionRepository;
    private AttemptRepository attemptRepository;
    private AuditService auditService;
    private UserRepository userRepository;
    @Autowired(required = false)
    private TestStudentAttemptGrantRepository attemptGrantRepository;
    @Autowired(required = false)
    private AcademicFlowRepository academicFlowRepository;
    @Autowired(required = false)
    private AcademicGroupRepository academicGroupRepository;
    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public void setAcademicFlowRepository(AcademicFlowRepository academicFlowRepository) {
        this.academicFlowRepository = academicFlowRepository;
    }

    public void setAcademicGroupRepository(AcademicGroupRepository academicGroupRepository) {
        this.academicGroupRepository = academicGroupRepository;
    }

    public TestService(
            TestRepository testRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptService attemptService,
            IMapping<Test, TestResponse> testMapper,
            IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper,
            LeaderboardService leaderboardService
    ) {
        this(
                testRepository,
                ctfTaskRepository,
                attemptService,
                testMapper,
                ctfTaskMapper,
                leaderboardService,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null
        );
    }

    @Autowired
    public TestService(
            TestRepository testRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptService attemptService,
            IMapping<Test, TestResponse> testMapper,
            IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper,
            LeaderboardService leaderboardService,
            @Autowired(required = false) QuizQuestionRepository quizQuestionRepository,
            @Autowired(required = false) QuizOptionRepository quizOptionRepository,
            @Autowired(required = false) QuizAttemptRepository quizAttemptRepository,
            @Autowired(required = false) StudentRepository studentRepository,
            @Autowired(required = false) CompetitionRepository competitionRepository,
            @Autowired(required = false) AttemptRepository attemptRepository,
            @Autowired(required = false) AuditService auditService,
            @Autowired(required = false) UserRepository userRepository
    ) {
        this.testRepository = testRepository;
        this.ctfTaskRepository = ctfTaskRepository;
        this.attemptService = attemptService;
        this.testMapper = testMapper;
        this.ctfTaskMapper = ctfTaskMapper;
        this.leaderboardService = leaderboardService;
        this.quizQuestionRepository = quizQuestionRepository;
        this.quizOptionRepository = quizOptionRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.studentRepository = studentRepository;
        this.competitionRepository = competitionRepository;
        this.attemptRepository = attemptRepository;
        this.auditService = auditService;
        this.userRepository = userRepository;
    }

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setQuizOptionRepository(QuizOptionRepository quizOptionRepository) {
        this.quizOptionRepository = quizOptionRepository;
    }

    public void setQuizAttemptRepository(QuizAttemptRepository quizAttemptRepository) {
        this.quizAttemptRepository = quizAttemptRepository;
    }

    public void setStudentRepository(StudentRepository studentRepository) {
        this.studentRepository = studentRepository;
    }

    public void setCompetitionRepository(CompetitionRepository competitionRepository) {
        this.competitionRepository = competitionRepository;
    }

    public void setAttemptRepository(AttemptRepository attemptRepository) {
        this.attemptRepository = attemptRepository;
    }

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public void setAttemptGrantRepository(TestStudentAttemptGrantRepository attemptGrantRepository) {
        this.attemptGrantRepository = attemptGrantRepository;
    }

    @Transactional(readOnly = true)
    public List<TestResponse> getPublishedTests() {
        return getPublishedTestsForCaller(null);
    }

    @Transactional(readOnly = true)
    public List<TestResponse> getPublishedTestsForCaller(User user) {
        List<Test> published = testRepository.findAllByStatus(TestStatus.PUBLISHED);
        boolean isCallerAuthenticated = user != null || SecurityContextHolder.getContext().getAuthentication() != null;
        Map<UUID, Integer> extraByTestId = Collections.emptyMap();
        if (isCallerAuthenticated && !isAdminOrInstructor(user)) {
            Student student = resolveCurrentStudent(user);
            AudienceScope.StudentAudience audience = student != null
                    ? AudienceScope.resolveFromStudent(student, null)
                    : AudienceScope.StudentAudience.NONE;
            published = published.stream()
                    .filter(t -> AudienceScope.isTestVisibleToStudent(t, audience))
                    .toList();
            if (student != null && student.getId() != null && attemptGrantRepository != null && !published.isEmpty()) {
                extraByTestId = attemptGrantRepository.findAllByStudentId(student.getId()).stream()
                        .filter(g -> g != null && g.getTestId() != null)
                        .collect(Collectors.toMap(
                                TestStudentAttemptGrant::getTestId,
                                g -> Math.max(0, g.getExtraAttempts()),
                                Integer::max
                        ));
            }
        }
        return mapTests(published, extraByTestId);
    }

    @Transactional(readOnly = true)
    public List<CtfTaskResponse> getChallengesForTest(UUID testId) {
        return getChallengesForTestForCaller(testId, null);
    }

    @Transactional(readOnly = true)
    public List<CtfTaskResponse> getChallengesForTestForCaller(UUID testId, User user) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));
        boolean staff = isAdminOrInstructor(user);
        if (!staff && (user != null || SecurityContextHolder.getContext().getAuthentication() != null)) {
            if (test.getStatus() != TestStatus.PUBLISHED) {
                throw new AccessDeniedException("Test is not published");
            }
            requireActiveStudentQuizAttemptForViewing(test, user);
            List<CtfTask> visible = filterVisibleTasksForStudent(test.getTasks());
            return enrichWithSolveStats(ctfTaskMapper.mappingList(visible), true);
        }
        List<CtfTask> tasks = test.getTasks() != null ? List.copyOf(test.getTasks()) : List.of();
        return enrichWithSolveStats(ctfTaskMapper.mappingList(tasks), false);
    }

    @Transactional
    public ChallengeSubmitResponse submitChallengeFlag(UUID testId, UUID challengeId, String flag, User user) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));

        if (test.getStatus() != TestStatus.PUBLISHED) {
            throw new IllegalStateException("Test is not published");
        }

        Collection<CtfTask> testTasks = test.getTasks() != null ? test.getTasks() : List.of();
        CtfTask task = testTasks.stream()
                .filter(c -> c != null && challengeId.equals(c.getId()))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Challenge not found in this test"));
        if ("RESERVE".equalsIgnoreCase(task.getPool())) {
            throw new IllegalArgumentException("Task is not available");
        }

        UUID userId = resolveUserId(user);
        if (userId == null) {
            throw new AccessDeniedException("Authentication is required");
        }
        requireActiveStudentQuizAttemptForSubmission(test, userId);

        return attemptService.submitFlag(userId, challengeId, flag);
    }

    private void requireActiveStudentQuizAttemptForViewing(Test test, User user) {
        UUID userId = resolveUserId(user);
        if (userId == null) {
            throw new AccessDeniedException("Для просмотра практических заданий необходимо начать попытку прохождения теста");
        }
        if (studentRepository == null || quizAttemptRepository == null) {
            throw new AccessDeniedException("Для просмотра практических заданий необходимо начать попытку прохождения теста");
        }
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new AccessDeniedException("Профиль студента не найден"));
        if (student.getStatus() != StudentStatus.ACTIVE && student.getStatus() != StudentStatus.OUT_OF_RATING) {
            throw new AccessDeniedException("Просмотр практических заданий недоступен для текущего статуса учётной записи");
        }
        if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
            throw new AccessDeniedException("Тест недоступен для вашей группы");
        }

        Instant now = Instant.now();
        List<QuizAttempt> activeAttempts = quizAttemptRepository.findAllByQuizIdAndStudentId(test.getId(), student.getId())
                .stream()
                .filter(a -> a != null && a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .toList();
        if (activeAttempts.isEmpty()) {
            throw new AccessDeniedException("Для просмотра практических заданий необходимо начать попытку прохождения теста");
        }
        boolean hasNonExpired = activeAttempts.stream()
                .anyMatch(a -> !QuizService.isAttemptExpired(test, a, now, 0L));
        if (!hasNonExpired) {
            throw new AccessDeniedException("Время на прохождение теста истекло");
        }
    }

    private void requireActiveStudentQuizAttemptForSubmission(Test test, UUID userId) {
        if (studentRepository == null || quizAttemptRepository == null) {
            throw new IllegalStateException("No active attempt found for this quiz");
        }
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (student.getStatus() != StudentStatus.ACTIVE && student.getStatus() != StudentStatus.OUT_OF_RATING) {
            throw new IllegalStateException("Student status does not allow submissions: " + student.getStatus());
        }
        if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
            throw new AccessDeniedException("Тест недоступен для вашей группы");
        }

        Instant now = Instant.now();
        List<QuizAttempt> activeAttempts = quizAttemptRepository.findAllByQuizIdAndStudentId(test.getId(), student.getId())
                .stream()
                .filter(a -> a != null && a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .toList();
        if (activeAttempts.isEmpty()) {
            throw new IllegalStateException("No active attempt found for this quiz");
        }
        boolean hasValidWithinGrace = activeAttempts.stream()
                .anyMatch(a -> !QuizService.isAttemptExpired(test, a, now, QuizService.SUBMIT_GRACE_SECONDS));
        if (!hasValidWithinGrace) {
            throw new IllegalStateException("Quiz time limit exceeded");
        }
    }

    private List<CtfTask> filterVisibleTasksForStudent(Collection<CtfTask> tasks) {
        if (tasks == null || tasks.isEmpty()) {
            return List.of();
        }
        return tasks.stream()
                .filter(t -> t != null && !"RESERVE".equalsIgnoreCase(t.getPool()))
                .toList();
    }

    private List<CtfTaskResponse> enrichWithSolveStats(List<CtfTaskResponse> responses, boolean forStudent) {
        if (responses == null || responses.isEmpty() || attemptRepository == null) {
            return responses;
        }
        if (forStudent && isLeaderboardFrozen()) {
            return responses.stream()
                    .map(r -> r == null ? null : r.withSolveStats(0L))
                    .toList();
        }
        List<UUID> taskIds = responses.stream()
                .filter(Objects::nonNull)
                .map(CtfTaskResponse::id)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (taskIds.isEmpty()) {
            return responses;
        }
        Map<UUID, Long> solvedCounts = new HashMap<>();
        List<Object[]> rows = attemptRepository.countCorrectAttemptsByTaskIdIn(taskIds);
        if (rows != null) {
            for (Object[] row : rows) {
                if (row != null && row.length >= 2 && row[0] instanceof UUID tid && row[1] instanceof Number cnt) {
                    solvedCounts.put(tid, cnt.longValue());
                }
            }
        }
        return responses.stream()
                .map(r -> r == null || r.id() == null ? r : r.withSolveStats(solvedCounts.getOrDefault(r.id(), 0L)))
                .toList();
    }

    private boolean isLeaderboardFrozen() {
        if (competitionRepository == null) {
            return false;
        }
        return competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE).stream()
                .anyMatch(Competition::isLeaderboardHidden);
    }

    @Transactional(readOnly = true)
    public List<TestResponse> getAllTests() {
        return mapTests(testRepository.findAll());
    }

    @Transactional(readOnly = true)
    public TestResponse getTestById(UUID id) {
        return mapTest(testRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Test not found")));
    }

    @Transactional
    public TestResponse createTest(TestRequest request) {
        validateTestRequest(request);
        AudienceScope.ResolvedTargets targets = AudienceScope.resolveTargets(
                request.visibilityScope(),
                request.targetFlowIds(),
                request.targetGroupIds(),
                academicFlowRepository,
                academicGroupRepository
        );
        TestType type = determineTestType(request.type(), request.title());
        boolean requiredForCtfAccess = request.competitionId() != null && Boolean.TRUE.equals(request.requiredForCtfAccess());
        boolean showAnswers = request.showAnswersAfterSubmit() == null || Boolean.TRUE.equals(request.showAnswersAfterSubmit());
        Instant visibleUntil = showAnswers ? request.answersVisibleUntil() : null;
        int maxAttempts = request.maxAttempts() != null ? request.maxAttempts() : 1;
        Test test = Test.builder()
                .title(request.title().trim())
                .description(request.description())
                .status(request.status())
                .timeLimitMinutes(request.timeLimitMinutes())
                .passingScore(request.passingScore() != null ? request.passingScore() : 50)
                .questionsCount(0)
                .competitionId(request.competitionId())
                .requiredForCtfAccess(requiredForCtfAccess)
                .showAnswersAfterSubmit(showAnswers)
                .answersVisibleUntil(visibleUntil)
                .maxAttempts(maxAttempts)
                .type(type)
                .ktNumber(type != null && type.isControlPoint() ? request.ktNumber() : null)
                .visibilityScope(targets.scope())
                .targetFlows(targets.flows())
                .targetGroups(targets.groups())
                .build();
        Test saved = testRepository.save(test);
        if (saved.getStatus() == TestStatus.PUBLISHED) {
            publishTestOpenedNotification(saved, resolveVisibleStudentUserIds(saved));
        }
        broadcastLeaderboard();
        logStaffAudit(
                "TEST_CREATE",
                saved.getId() != null ? saved.getId().toString() : request.title().trim(),
                null,
                "status=" + saved.getStatus() + ", type=" + saved.getType()
                        + ", ktNumber=" + saved.getKtNumber() + ", scope=" + saved.getVisibilityScope()
                        + ", requiredForCtfAccess=" + saved.isRequiredForCtfAccess()
                        + ", maxAttempts=" + saved.getMaxAttempts()
                        + ", showAnswersAfterSubmit=" + saved.isShowAnswersAfterSubmit()
                        + ", answersVisibleUntil=" + saved.getAnswersVisibleUntil()
        );
        return mapTest(saved);
    }

    @Transactional
    public TestResponse updateTest(UUID id, TestRequest request) {
        validateTestRequest(request);
        Test test = testRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));

        if (request.status() == TestStatus.PUBLISHED) {
            validatePublishableQuestions(id);
        }

        AudienceScope.ResolvedTargets targets = AudienceScope.resolveTargets(
                request.visibilityScope(),
                request.targetFlowIds(),
                request.targetGroupIds(),
                academicFlowRepository,
                academicGroupRepository
        );

        TestStatus previousStatus = test.getStatus();
        Set<UUID> previousRecipients = previousStatus == TestStatus.PUBLISHED
                ? new LinkedHashSet<>(resolveVisibleStudentUserIds(test))
                : Collections.emptySet();

        String oldSummary = "status=" + test.getStatus() + ", type=" + test.getType()
                + ", ktNumber=" + test.getKtNumber() + ", passingScore=" + test.getPassingScore()
                + ", scope=" + test.getVisibilityScope()
                + ", requiredForCtfAccess=" + test.isRequiredForCtfAccess()
                + ", maxAttempts=" + test.getMaxAttempts()
                + ", showAnswersAfterSubmit=" + test.isShowAnswersAfterSubmit()
                + ", answersVisibleUntil=" + test.getAnswersVisibleUntil();

        boolean requiredForCtfAccess = request.competitionId() != null && Boolean.TRUE.equals(request.requiredForCtfAccess());
        boolean showAnswers = request.showAnswersAfterSubmit() == null || Boolean.TRUE.equals(request.showAnswersAfterSubmit());
        Instant visibleUntil = showAnswers ? request.answersVisibleUntil() : null;
        int maxAttempts = request.maxAttempts() != null ? request.maxAttempts() : 1;

        test.setTitle(request.title().trim());
        test.setDescription(request.description());
        test.setStatus(request.status());
        test.setTimeLimitMinutes(request.timeLimitMinutes());
        if (request.passingScore() != null) {
            test.setPassingScore(request.passingScore());
        }
        if (quizQuestionRepository != null) {
            test.setQuestionsCount(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(id).size());
        }
        test.setCompetitionId(request.competitionId());
        test.setRequiredForCtfAccess(requiredForCtfAccess);
        test.setShowAnswersAfterSubmit(showAnswers);
        test.setAnswersVisibleUntil(visibleUntil);
        test.setMaxAttempts(maxAttempts);
        if (request.type() != null) {
            test.setType(request.type());
        } else if (test.getType() == null) {
            test.setType(determineTestType(null, request.title() != null ? request.title() : test.getTitle()));
        }
        if (test.getType() != null && test.getType().isControlPoint()) {
            test.setKtNumber(request.ktNumber());
        } else {
            test.setKtNumber(null);
        }
        test.setVisibilityScope(targets.scope());
        test.setTargetFlows(targets.flows());
        test.setTargetGroups(targets.groups());

        Test saved = testRepository.save(test);
        if (previousStatus != TestStatus.PUBLISHED && saved.getStatus() == TestStatus.PUBLISHED) {
            publishTestOpenedNotification(saved, resolveVisibleStudentUserIds(saved));
        } else if (previousStatus == TestStatus.PUBLISHED && saved.getStatus() == TestStatus.PUBLISHED) {
            List<UUID> addedRecipients = resolveVisibleStudentUserIds(saved).stream()
                    .filter(uid -> !previousRecipients.contains(uid))
                    .toList();
            if (!addedRecipients.isEmpty()) {
                publishTestOpenedNotification(saved, addedRecipients);
            }
        }
        broadcastLeaderboard();
        logStaffAudit(
                "TEST_UPDATE",
                id.toString(),
                oldSummary,
                "status=" + saved.getStatus() + ", type=" + saved.getType()
                        + ", ktNumber=" + saved.getKtNumber() + ", passingScore=" + saved.getPassingScore()
                        + ", scope=" + saved.getVisibilityScope()
                        + ", requiredForCtfAccess=" + saved.isRequiredForCtfAccess()
                        + ", maxAttempts=" + saved.getMaxAttempts()
                        + ", showAnswersAfterSubmit=" + saved.isShowAnswersAfterSubmit()
                        + ", answersVisibleUntil=" + saved.getAnswersVisibleUntil()
        );
        return mapTest(saved);
    }

    private void validatePublishableQuestions(UUID testId) {
        if (quizQuestionRepository == null || quizOptionRepository == null || testId == null) {
            return;
        }
        List<QuizQuestion> questions = quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(testId);
        if (questions.isEmpty()) {
            return;
        }
        List<UUID> qIds = questions.stream().map(QuizQuestion::getId).filter(Objects::nonNull).toList();
        List<QuizOption> allOptions = qIds.isEmpty()
                ? Collections.emptyList()
                : quizOptionRepository.findAllByQuestionIdIn(qIds);

        for (QuizQuestion q : questions) {
            if (q.getPoints() == null || q.getPoints() <= 0) {
                continue;
            }
            if ("TEXT".equalsIgnoreCase(q.getType())) {
                continue;
            }
            List<QuizOption> qOptions = allOptions.stream()
                    .filter(o -> Objects.equals(o.getQuestionId(), q.getId()))
                    .toList();
            if ("SEQUENCE".equalsIgnoreCase(q.getType())) {
                if (qOptions.size() < 2 || qOptions.stream().anyMatch(o -> o.getSequenceOrder() == null)) {
                    throw new IllegalStateException(
                            "Невозможно опубликовать тест: вопрос «" + q.getText() + "» (SEQUENCE) должен иметь минимум 2 варианта с заданным порядком"
                    );
                }
            } else if ("RADIO".equalsIgnoreCase(q.getType())) {
                long correctCount = qOptions.stream().filter(QuizOption::isCorrect).count();
                if (correctCount != 1) {
                    throw new IllegalStateException(
                            "Невозможно опубликовать тест: вопрос «" + q.getText() + "» (RADIO) должен иметь ровно 1 правильный вариант ответа"
                    );
                }
            } else {
                boolean hasCorrect = qOptions.stream().anyMatch(QuizOption::isCorrect);
                if (!hasCorrect) {
                    throw new IllegalStateException(
                            "Невозможно опубликовать тест: вопрос «" + q.getText() + "» не имеет правильного варианта ответа"
                    );
                }
            }
        }
    }

    private void validateTestRequest(TestRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required");
        }
        if (request.title() == null || request.title().isBlank()) {
            throw new IllegalArgumentException("Title is required");
        }
        if (request.title().trim().length() > 200) {
            throw new IllegalArgumentException("Title must not exceed 200 characters");
        }
        if (request.ktNumber() != null && (request.ktNumber() < 1 || request.ktNumber() > 4)) {
            throw new IllegalArgumentException("ktNumber must be between 1 and 4");
        }
        if (request.maxAttempts() != null && (request.maxAttempts() < 1 || request.maxAttempts() > 100)) {
            throw new IllegalArgumentException("maxAttempts must be between 1 and 100");
        }
        if (request.competitionId() != null
                && competitionRepository != null
                && !competitionRepository.existsById(request.competitionId())) {
            throw new IllegalArgumentException("Competition not found");
        }
    }

    private List<TestResponse> mapTests(List<Test> tests) {
        return mapTests(tests, Collections.emptyMap());
    }

    private List<TestResponse> mapTests(List<Test> tests, Map<UUID, Integer> extraAttemptsByTestId) {
        if (tests == null || tests.isEmpty()) {
            return Collections.emptyList();
        }
        List<UUID> ids = tests.stream().map(Test::getId).toList();
        List<QuizQuestion> questions = quizQuestionRepository != null
                ? quizQuestionRepository.findAllByTestIdIn(ids)
                : Collections.emptyList();
        Map<UUID, Integer> counts = KtScoreCalculator.computeQuestionCounts(questions);
        Map<UUID, Integer> maxScores = KtScoreCalculator.computeQuestionMaxScores(questions);
        return tests.stream()
                .map(t -> {
                    int fallbackCount = t.getQuestionsCount() != null ? t.getQuestionsCount() : 0;
                    int resolvedCount = quizQuestionRepository != null
                            ? counts.getOrDefault(t.getId(), 0)
                            : fallbackCount;
                    int extra = extraAttemptsByTestId != null ? extraAttemptsByTestId.getOrDefault(t.getId(), 0) : 0;
                    return toTestResponse(t, resolvedCount, maxScores.getOrDefault(t.getId(), 0), extra);
                })
                .toList();
    }

    private TestResponse mapTest(Test test) {
        if (test == null) {
            return null;
        }
        if (quizQuestionRepository != null && test.getId() != null) {
            List<QuizQuestion> questions = quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(test.getId());
            int count = questions.size();
            int maxScore = questions.stream()
                    .mapToInt(q -> q.getPoints() != null ? Math.max(0, q.getPoints()) : 0)
                    .sum();
            return toTestResponse(test, count, maxScore, 0);
        }
        int fallbackCount = test.getQuestionsCount() != null ? test.getQuestionsCount() : 0;
        return toTestResponse(test, fallbackCount, 0, 0);
    }

    private TestResponse toTestResponse(Test from, int actualQuestionCount, int maxScore, int studentExtraAttempts) {
        TestResponse base = testMapper.mapping(from);
        return new TestResponse(
                base.id(),
                base.title(),
                base.description(),
                base.status(),
                base.timeLimitMinutes(),
                base.passingScore(),
                actualQuestionCount,
                base.competitionId(),
                base.createdAt(),
                base.updatedAt(),
                base.type(),
                base.ktNumber(),
                maxScore,
                base.visibilityScope() != null ? base.visibilityScope() : VisibilityScope.ALL,
                base.targetFlowIds() != null ? base.targetFlowIds() : Collections.emptyList(),
                base.targetFlowNames() != null ? base.targetFlowNames() : Collections.emptyList(),
                base.targetGroupIds() != null ? base.targetGroupIds() : Collections.emptyList(),
                base.targetGroupNames() != null ? base.targetGroupNames() : Collections.emptyList(),
                base.requiredForCtfAccess(),
                base.showAnswersAfterSubmit(),
                base.answersVisibleUntil(),
                base.maxAttempts() >= 1 ? base.maxAttempts() : 1,
                Math.max(0, studentExtraAttempts)
        );
    }

    private Student resolveCurrentStudent(User user) {
        if (studentRepository == null) {
            return null;
        }
        UUID userId = resolveUserId(user);
        if (userId == null) {
            return null;
        }
        return studentRepository.findByUserId(userId).orElse(null);
    }

    private AudienceScope.StudentAudience resolveStudentAudience(User user) {
        if (studentRepository == null) {
            return AudienceScope.StudentAudience.NONE;
        }
        UUID userId = resolveUserId(user);
        if (userId == null) {
            return AudienceScope.StudentAudience.NONE;
        }
        return studentRepository.findByUserId(userId)
                .map(s -> AudienceScope.resolveFromStudent(s, null))
                .orElse(AudienceScope.StudentAudience.NONE);
    }

    private boolean isAdminOrInstructor(User user) {
        if (user != null) {
            return user.getRole() == Role.ADMIN || user.getRole() == Role.INSTRUCTOR;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return false;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getRole() == Role.ADMIN || u.getRole() == Role.INSTRUCTOR;
        }
        return auth.getAuthorities().stream().anyMatch(a -> {
            String r = a.getAuthority();
            return "ROLE_ADMIN".equals(r) || "ADMIN".equals(r)
                    || "ROLE_INSTRUCTOR".equals(r) || "INSTRUCTOR".equals(r)
                    || "ROLE_TEACHER".equals(r) || "TEACHER".equals(r);
        });
    }

    private UUID resolveUserId(User user) {
        if (user != null && user.getId() != null) {
            return user.getId();
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null) {
            if (auth.getPrincipal() instanceof User u) {
                return u.getId();
            }
            if (userRepository != null && auth.getName() != null) {
                return userRepository.findByUsername(auth.getName())
                        .or(() -> userRepository.findByEmail(auth.getName()))
                        .map(User::getId)
                        .orElse(null);
            }
        }
        return null;
    }

    private TestType determineTestType(TestType explicitType, String title) {
        if (explicitType != null) {
            return explicitType;
        }
        if (title != null && (title.toUpperCase().contains("КТ") || title.toLowerCase().contains("контрольн"))) {
            return TestType.CONTROL_POINT;
        }
        return TestType.LECTURE;
    }

    private void broadcastLeaderboard() {
        if (leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
    }

    private void logStaffAudit(String action, String targetId, String oldVal, String newVal) {
        if (auditService == null) {
            return;
        }
        UUID actorId = null;
        String actorName = "STAFF";
        String actorRole = "STAFF";
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null) {
            if (auth.getPrincipal() instanceof User u) {
                actorId = u.getId();
                actorName = u.getUsername() != null ? u.getUsername() : u.getEmail();
                actorRole = u.getRole() != null ? u.getRole().name() : "STAFF";
            } else if (auth.getName() != null) {
                actorName = auth.getName();
            }
        }
        auditService.logEvent(actorId, actorName, actorRole, action, targetId, oldVal, newVal, null);
    }

    @Transactional
    public void deleteTest(UUID id) {
        Test existing = testRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));
        String oldSummary = "title=" + existing.getTitle() + ", status=" + existing.getStatus() + ", type=" + existing.getType();
        testRepository.deleteQuizAttemptsByTestId(id);
        testRepository.deleteById(id);
        broadcastLeaderboard();
        logStaffAudit("TEST_DELETE", id.toString(), oldSummary, "DELETED");
    }

    @Transactional
    public void addChallengeToTest(UUID testId, UUID challengeId) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));
        CtfTask task = ctfTaskRepository.findById(challengeId)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));

        if (test.getTasks().add(task)) {
            testRepository.save(test);
            broadcastLeaderboard();
            logStaffAudit("TEST_CHALLENGE_ADD", testId.toString(), null, "challengeId=" + challengeId);
        }
    }

    @Transactional
    public void removeChallengeFromTest(UUID testId, UUID challengeId) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));
        CtfTask task = ctfTaskRepository.findById(challengeId)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));

        if (test.getTasks().remove(task)) {
            testRepository.save(test);
            broadcastLeaderboard();
            logStaffAudit("TEST_CHALLENGE_REMOVE", testId.toString(), "challengeId=" + challengeId, "REMOVED");
        }
    }

    @Transactional
    public TestResponse cloneTest(UUID id) {
        Test source = testRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));

        Test copy = Test.builder()
                .title(appendTestCopySuffix(source.getTitle(), 200))
                .description(source.getDescription())
                .status(TestStatus.DRAFT)
                .timeLimitMinutes(source.getTimeLimitMinutes() != null ? source.getTimeLimitMinutes() : 60)
                .passingScore(source.getPassingScore() != null ? source.getPassingScore() : 50)
                .questionsCount(0)
                .competitionId(source.getCompetitionId())
                .requiredForCtfAccess(source.getCompetitionId() != null && source.isRequiredForCtfAccess())
                .showAnswersAfterSubmit(source.isShowAnswersAfterSubmit())
                .answersVisibleUntil(source.getAnswersVisibleUntil())
                .maxAttempts(source.getMaxAttempts() != null && source.getMaxAttempts() >= 1 ? source.getMaxAttempts() : 1)
                .type(source.getType() != null ? source.getType() : TestType.LECTURE)
                .ktNumber(source.getKtNumber())
                .visibilityScope(source.getVisibilityScope() != null ? source.getVisibilityScope() : VisibilityScope.ALL)
                .targetFlows(source.getTargetFlows() != null
                        ? new LinkedHashSet<>(source.getTargetFlows())
                        : new LinkedHashSet<>())
                .targetGroups(source.getTargetGroups() != null
                        ? new LinkedHashSet<>(source.getTargetGroups())
                        : new LinkedHashSet<>())
                .tasks(source.getTasks() != null
                        ? new LinkedHashSet<>(source.getTasks())
                        : new LinkedHashSet<>())
                .build();

        Test savedTest = testRepository.save(copy);

        if (quizQuestionRepository != null) {
            List<QuizQuestion> sourceQuestions = quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(id);
            if (!sourceQuestions.isEmpty()) {
                List<UUID> sourceQuestionIds = sourceQuestions.stream()
                        .map(QuizQuestion::getId)
                        .filter(Objects::nonNull)
                        .toList();
                Map<UUID, List<QuizOption>> optionsByQuestion = new HashMap<>();
                if (quizOptionRepository != null && !sourceQuestionIds.isEmpty()) {
                    List<QuizOption> allOptions = quizOptionRepository.findAllByQuestionIdIn(sourceQuestionIds);
                    for (QuizOption opt : allOptions) {
                        if (opt != null && opt.getQuestionId() != null) {
                            optionsByQuestion.computeIfAbsent(opt.getQuestionId(), k -> new ArrayList<>()).add(opt);
                        }
                    }
                }
                List<QuizOption> optionsToSave = new ArrayList<>();
                for (QuizQuestion sq : sourceQuestions) {
                    QuizQuestion copiedQ = QuizQuestion.builder()
                            .testId(savedTest.getId())
                            .type(sq.getType())
                            .text(sq.getText())
                            .description(sq.getDescription())
                            .points(sq.getPoints() != null ? sq.getPoints() : 0)
                            .ordering(sq.getOrdering() != null ? sq.getOrdering() : 0)
                            .build();
                    QuizQuestion savedQ = quizQuestionRepository.save(copiedQ);

                    List<QuizOption> srcOpts = new ArrayList<>(optionsByQuestion.getOrDefault(sq.getId(), Collections.emptyList()));
                    srcOpts.sort(QuizService.CANONICAL_OPTION_COMPARATOR);
                    for (QuizOption so : srcOpts) {
                        optionsToSave.add(QuizOption.builder()
                                .questionId(savedQ.getId())
                                .optionText(so.getOptionText())
                                .isCorrect(so.isCorrect())
                                .sequenceOrder(so.getSequenceOrder())
                                .build());
                    }
                }
                if (quizOptionRepository != null && !optionsToSave.isEmpty()) {
                    quizOptionRepository.saveAll(optionsToSave);
                }
                savedTest.setQuestionsCount(sourceQuestions.size());
                savedTest = testRepository.save(savedTest);
            }
        }

        broadcastLeaderboard();
        logStaffAudit(
                "TEST_CLONE",
                savedTest.getId() != null ? savedTest.getId().toString() : id.toString(),
                "sourceId=" + id,
                "status=" + savedTest.getStatus() + ", questions=" + savedTest.getQuestionsCount()
        );
        return mapTest(savedTest);
    }

    @Transactional
    public QuizQuestionWithOptionsAdminResponse cloneQuestion(UUID testId, UUID questionId) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Test not found"));
        if (quizQuestionRepository == null) {
            throw new IllegalStateException("Quiz question repository is not configured");
        }
        QuizQuestion source = quizQuestionRepository.findById(questionId)
                .orElseThrow(() -> new IllegalArgumentException("Question not found"));
        if (!testId.equals(source.getTestId())) {
            throw new IllegalArgumentException("Question does not belong to this test");
        }

        List<QuizQuestion> existing = quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(testId);
        int nextOrdering = existing.stream()
                .mapToInt(q -> q.getOrdering() != null ? q.getOrdering() : 0)
                .max()
                .orElse(0) + 1;

        QuizQuestion copiedQ = QuizQuestion.builder()
                .testId(testId)
                .type(source.getType())
                .text(source.getText())
                .description(source.getDescription())
                .points(source.getPoints() != null ? source.getPoints() : 0)
                .ordering(nextOrdering)
                .build();
        QuizQuestion savedQ = quizQuestionRepository.save(copiedQ);

        List<QuizOption> savedOptions = new ArrayList<>();
        if (quizOptionRepository != null) {
            List<QuizOption> sourceOptions = new ArrayList<>(quizOptionRepository.findAllByQuestionIdIn(List.of(questionId)));
            sourceOptions.sort(QuizService.CANONICAL_OPTION_COMPARATOR);
            List<QuizOption> optionCopies = sourceOptions.stream()
                    .map(so -> QuizOption.builder()
                            .questionId(savedQ.getId())
                            .optionText(so.getOptionText())
                            .isCorrect(so.isCorrect())
                            .sequenceOrder(so.getSequenceOrder())
                            .build())
                    .toList();
            if (!optionCopies.isEmpty()) {
                savedOptions = quizOptionRepository.saveAll(optionCopies);
            }
        }

        test.setQuestionsCount(existing.size() + 1);
        testRepository.save(test);
        broadcastLeaderboard();
        logStaffAudit(
                "QUIZ_QUESTION_CLONE",
                savedQ.getId() != null ? savedQ.getId().toString() : questionId.toString(),
                "sourceQuestionId=" + questionId,
                "testId=" + testId + ", ordering=" + nextOrdering
        );

        List<QuizOptionAdminResponse> optionDtos = savedOptions.stream()
                .map(QuizOptionAdminResponse::from)
                .toList();
        return new QuizQuestionWithOptionsAdminResponse(QuizQuestionAdminResponse.from(savedQ), optionDtos);
    }

    private List<UUID> resolveVisibleStudentUserIds(Test test) {
        if (studentRepository == null || test == null) {
            return Collections.emptyList();
        }
        List<Student> students = studentRepository.findAllWithAcademicGroup();
        if (students == null || students.isEmpty()) {
            return Collections.emptyList();
        }
        return students.stream()
                .filter(s -> s != null && s.getUserId() != null)
                .filter(s -> s.getStatus() != StudentStatus.BLOCKED
                        && s.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION)
                .filter(s -> AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(s, null)))
                .map(Student::getUserId)
                .distinct()
                .toList();
    }

    private void publishTestOpenedNotification(Test test, Collection<UUID> recipientIds) {
        if (eventPublisher == null || test == null || recipientIds == null || recipientIds.isEmpty()) {
            return;
        }
        try {
            Integer ktNum = test.isControlPoint() ? test.getEffectiveKtNumber() : null;
            String title = ktNum != null
                    ? "Открыт тест КТ №" + ktNum + ": " + test.getTitle()
                    : "Открыт тест: " + test.getTitle();
            List<String> parts = new ArrayList<>();
            if (test.getTimeLimitMinutes() != null && test.getTimeLimitMinutes() > 0) {
                parts.add("Лимит: " + test.getTimeLimitMinutes() + " мин");
            }
            int attempts = test.getMaxAttempts() != null && test.getMaxAttempts() >= 1 ? test.getMaxAttempts() : 1;
            parts.add("Попыток: " + attempts);
            if (test.getPassingScore() != null) {
                parts.add("Проходной балл: " + test.getPassingScore() + "%");
            }
            if (test.isRequiredForCtfAccess()) {
                parts.add("Обязателен для доступа к CTF");
            }
            String body = String.join(" · ", parts);
            String link = test.getId() != null ? "/participant/test/" + test.getId() : "/participant/test";
            eventPublisher.publishEvent(NotificationEvent.forUsers(
                    recipientIds,
                    NotificationType.TEST_OPENED,
                    title,
                    body,
                    link
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt test publishing
        }
    }

    private static String appendTestCopySuffix(String title, int maxLength) {
        String suffix = " (копия)";
        String base = title != null ? title.trim() : "";
        if (base.length() + suffix.length() <= maxLength) {
            return base + suffix;
        }
        return base.substring(0, Math.max(0, maxLength - suffix.length())).trim() + suffix;
    }
}
