package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentKtScoreRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.tests.dto.QuestionAnswerDTO;
import com.arcx.ctfplatform.tests.dto.QuizOptionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizOptionRequest;
import com.arcx.ctfplatform.tests.dto.QuizOptionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizQuestionRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionWithOptionsAdminResponse;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptAnswer;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestStudentAttemptGrant;
import com.arcx.ctfplatform.tests.repository.QuizAttemptAnswerRepository;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

@Service
public class QuizService {

    private static final Set<String> ALLOWED_QUESTION_TYPES = Set.of("RADIO", "CHECKBOX", "SEQUENCE", "TEXT");
    public static final int MAX_ANSWERS_PER_SUBMISSION = 500;
    public static final int MAX_OPTIONS_PER_ANSWER = 100;
    public static final int MAX_TEXT_ANSWER_LENGTH = 10_000;

    public static final Comparator<QuizOption> CANONICAL_OPTION_COMPARATOR = Comparator
            .comparing(QuizOption::getSequenceOrder, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(QuizOption::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    public static final long RESUME_EXPIRY_GRACE_SECONDS = 0L;
    public static final long SUBMIT_GRACE_SECONDS = 90L;
    public static final long SCHEDULER_EXPIRY_GRACE_SECONDS = 120L;

    private final QuizAttemptRepository attemptRepository;
    private final QuizQuestionRepository questionRepository;
    private final QuizOptionRepository optionRepository;
    private final TestRepository testRepository;
    private final StudentRepository studentRepository;
    private final LeaderboardService leaderboardService;
    private final AuditService auditService;
    private final UserRepository userRepository;
    private final PlatformTransactionManager transactionManager;
    @Autowired(required = false)
    private QuizAttemptAnswerRepository answerRepository;
    @Autowired(required = false)
    private TestStudentAttemptGrantRepository attemptGrantRepository;
    @Autowired(required = false)
    private StudentKtScoreRepository studentKtScoreRepository;

    public void setAnswerRepository(QuizAttemptAnswerRepository answerRepository) {
        this.answerRepository = answerRepository;
    }

    public void setAttemptGrantRepository(TestStudentAttemptGrantRepository attemptGrantRepository) {
        this.attemptGrantRepository = attemptGrantRepository;
    }

    public void setStudentKtScoreRepository(StudentKtScoreRepository studentKtScoreRepository) {
        this.studentKtScoreRepository = studentKtScoreRepository;
    }

    public QuizService(
            QuizAttemptRepository attemptRepository,
            QuizQuestionRepository questionRepository,
            QuizOptionRepository optionRepository,
            TestRepository testRepository,
            StudentRepository studentRepository
    ) {
        this(attemptRepository, questionRepository, optionRepository, testRepository, studentRepository, null, null, null, null);
    }

    public QuizService(
            QuizAttemptRepository attemptRepository,
            QuizQuestionRepository questionRepository,
            QuizOptionRepository optionRepository,
            TestRepository testRepository,
            StudentRepository studentRepository,
            LeaderboardService leaderboardService,
            AuditService auditService,
            UserRepository userRepository
    ) {
        this(attemptRepository, questionRepository, optionRepository, testRepository, studentRepository,
                leaderboardService, auditService, userRepository, null);
    }

    @Autowired
    public QuizService(
            QuizAttemptRepository attemptRepository,
            QuizQuestionRepository questionRepository,
            QuizOptionRepository optionRepository,
            TestRepository testRepository,
            StudentRepository studentRepository,
            @Autowired(required = false) LeaderboardService leaderboardService,
            @Autowired(required = false) AuditService auditService,
            @Autowired(required = false) UserRepository userRepository,
            @Autowired(required = false) PlatformTransactionManager transactionManager
    ) {
        this.attemptRepository = attemptRepository;
        this.questionRepository = questionRepository;
        this.optionRepository = optionRepository;
        this.testRepository = testRepository;
        this.studentRepository = studentRepository;
        this.leaderboardService = leaderboardService;
        this.auditService = auditService;
        this.userRepository = userRepository;
        this.transactionManager = transactionManager;
    }

    @Transactional
    public QuizAttempt startQuiz(UUID quizId, UUID userId) {
        Student student = studentRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));
        validateStudentCanParticipateInQuiz(student);

        Test test = testRepository.findById(quizId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));

        if (test.getStatus() != TestStatus.PUBLISHED) {
            throw new IllegalStateException("Тест ещё не опубликован");
        }
        if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
            throw new AccessDeniedException("Тест недоступен для вашей группы");
        }

        List<QuizAttempt> attempts = attemptRepository.findAllByQuizIdAndStudentId(quizId, student.getId());
        Instant now = Instant.now();

        boolean hasPendingReview = attempts.stream()
                .anyMatch(a -> a.getStatus() == QuizAttemptStatus.PENDING_REVIEW);
        if (hasPendingReview) {
            throw new IllegalStateException("Вы уже сдали этот тест, работа ожидает проверки");
        }

        long completedCount = attempts.stream()
                .filter(a -> a != null && a.getStatus() == QuizAttemptStatus.COMPLETED)
                .count();
        int baseMax = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;
        int extra = attemptGrantRepository != null
                ? attemptGrantRepository.findByTestIdAndStudentId(quizId, student.getId())
                        .map(TestStudentAttemptGrant::getExtraAttempts)
                        .orElse(0)
                : 0;
        int totalAllowed = baseMax + Math.max(0, extra);
        if (completedCount >= totalAllowed) {
            throw new IllegalStateException(
                    totalAllowed <= 1
                            ? "Вы уже прошли этот тест"
                            : "Лимит попыток прохождения теста исчерпан"
            );
        }

        List<QuizAttempt> activeAttempts = attempts.stream()
                .filter(a -> a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .sorted(Comparator.comparing(QuizAttempt::getStartedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        if (!activeAttempts.isEmpty()) {
            QuizAttempt existing = activeAttempts.get(0);
            if (activeAttempts.size() > 1) {
                attemptRepository.deleteAll(activeAttempts.subList(1, activeAttempts.size()));
            }
            if (isAttemptExpired(test, existing, now, RESUME_EXPIRY_GRACE_SECONDS)) {
                return enrichTimingMetadata(completeExpiredAttempt(existing, test, now, userId, true), test, now);
            }
            return enrichTimingMetadata(existing, test, now);
        }

        int nextAttemptNumber = attempts.stream()
                .filter(Objects::nonNull)
                .mapToInt(a -> a.getAttemptNumber() != null ? a.getAttemptNumber() : 1)
                .max()
                .orElse(0) + 1;

        QuizAttempt attempt = QuizAttempt.builder()
                .quizId(quizId)
                .studentId(student.getId())
                .attemptNumber(nextAttemptNumber)
                .startedAt(now)
                .status(QuizAttemptStatus.IN_PROGRESS)
                .score(0)
                .build();

        return enrichTimingMetadata(attemptRepository.save(attempt), test, now);
    }

    @Transactional(readOnly = true)
    public List<QuizAttempt> getStudentAttempts(UUID userId) {
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));
        List<QuizAttempt> attempts = attemptRepository.findAllByStudentId(student.getId());
        if (attempts.isEmpty()) {
            return attempts;
        }
        Instant now = Instant.now();
        Set<UUID> quizIds = attempts.stream()
                .map(QuizAttempt::getQuizId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Test> testsById = testRepository.findAllById(quizIds).stream()
                .collect(Collectors.toMap(Test::getId, t -> t, (a, b) -> a));
        attempts.forEach(attempt -> enrichTimingMetadata(attempt, testsById.get(attempt.getQuizId()), now));
        return attempts;
    }

    @Transactional
    public QuizAttempt saveDraftAnswers(UUID quizId, UUID userId, List<QuestionAnswerDTO> answers) {
        if (answers != null && answers.size() > MAX_ANSWERS_PER_SUBMISSION) {
            throw new IllegalArgumentException("Превышено допустимое количество ответов в запросе");
        }
        Student student = studentRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));
        validateStudentCanParticipateInQuiz(student);

        Test test = testRepository.findById(quizId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        if (test.getStatus() != TestStatus.PUBLISHED) {
            throw new IllegalStateException("Тест ещё не опубликован");
        }
        if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
            throw new AccessDeniedException("Тест недоступен для вашей группы");
        }

        List<QuizAttempt> activeAttempts = attemptRepository.findAllByQuizIdAndStudentId(quizId, student.getId()).stream()
                .filter(a -> a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .sorted(Comparator.comparing(QuizAttempt::getStartedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        if (activeAttempts.isEmpty()) {
            throw new IllegalStateException("Активная попытка прохождения теста не найдена");
        }
        QuizAttempt candidate = activeAttempts.get(0);
        QuizAttempt attempt = candidate.getId() != null
                ? attemptRepository.findByIdWithLock(candidate.getId()).orElse(candidate)
                : candidate;
        if (attempt.getStatus() != QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Попытка прохождения теста уже завершена");
        }

        Instant now = Instant.now();
        if (isAttemptExpired(test, attempt, now, 0L)) {
            throw new IllegalStateException("Время на прохождение теста истекло");
        }

        Map<UUID, QuizQuestion> questionsById = questionRepository.findAllByTestIdOrderByOrderingAsc(test.getId()).stream()
                .filter(q -> q != null && q.getId() != null)
                .collect(Collectors.toMap(QuizQuestion::getId, q -> q, (a, b) -> a));

        Map<String, List<String>> draftMap = new LinkedHashMap<>();
        if (answers != null) {
            for (QuestionAnswerDTO dto : answers) {
                if (dto != null && dto.questionId() != null && questionsById.containsKey(dto.questionId())) {
                    QuizQuestion question = questionsById.get(dto.questionId());
                    draftMap.put(
                            dto.questionId().toString(),
                            QuizGradingSupport.normalizeAnswerForQuestion(question, dto.answers(), true)
                    );
                }
            }
        }
        attempt.setDraftAnswers(draftMap);
        QuizAttempt saved = attemptRepository.save(attempt);
        return enrichTimingMetadata(saved, test, now);
    }

    @Transactional
    public QuizAttempt submitAnswers(UUID quizId, UUID userId, List<QuestionAnswerDTO> answers) {
        if (answers != null && answers.size() > MAX_ANSWERS_PER_SUBMISSION) {
            throw new IllegalArgumentException("Превышено допустимое количество ответов в запросе");
        }
        Student student = studentRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));
        validateStudentCanParticipateInQuiz(student);

        List<QuizAttempt> activeAttempts = attemptRepository.findAllByQuizIdAndStudentId(quizId, student.getId()).stream()
                .filter(a -> a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                .sorted(Comparator.comparing(QuizAttempt::getStartedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        if (activeAttempts.isEmpty()) {
            throw new IllegalStateException("Активная попытка прохождения теста не найдена");
        }
        QuizAttempt candidate = activeAttempts.get(0);
        QuizAttempt attempt = candidate.getId() != null
                ? attemptRepository.findByIdWithLock(candidate.getId()).orElse(candidate)
                : candidate;
        if (attempt.getStatus() != QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Вы уже прошли этот тест");
        }

        Test test = testRepository.findById(attempt.getQuizId())
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        if (test.getStatus() != TestStatus.PUBLISHED) {
            throw new IllegalStateException("Тест ещё не опубликован");
        }
        if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
            throw new AccessDeniedException("Тест недоступен для вашей группы");
        }

        Instant now = Instant.now();
        if (isAttemptExpired(test, attempt, now, SUBMIT_GRACE_SECONDS)) {
            if (activeAttempts.size() > 1) {
                attemptRepository.deleteAll(activeAttempts.subList(1, activeAttempts.size()));
            }
            return enrichTimingMetadata(completeExpiredAttempt(attempt, test, now, userId, true), test, now);
        }

        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(test.getId());
        Map<UUID, QuizQuestion> questionsById = questions.stream()
                .filter(q -> q != null && q.getId() != null)
                .collect(Collectors.toMap(QuizQuestion::getId, q -> q, (a, b) -> a));
        List<UUID> questionIds = questions.stream().map(QuizQuestion::getId).collect(Collectors.toList());
        List<QuizOption> options = questionIds.isEmpty()
                ? Collections.emptyList()
                : optionRepository.findAllByQuestionIdIn(questionIds);

        Map<UUID, List<String>> answerMap = new LinkedHashMap<>();
        if (answers != null) {
            for (QuestionAnswerDTO dto : answers) {
                if (dto == null || dto.questionId() == null) {
                    continue;
                }
                QuizQuestion question = questionsById.get(dto.questionId());
                answerMap.put(dto.questionId(), QuizGradingSupport.normalizeAnswerForQuestion(question, dto.answers(), true));
            }
        }

        boolean requiresManualReview = questions.stream().anyMatch(QuizGradingSupport::isTextQuestion);
        double autoTotalScore = persistAndGradeAttemptAnswers(attempt, questions, options, answerMap, true);

        Map<String, List<String>> savedDraftSnapshot = new LinkedHashMap<>();
        answerMap.forEach((k, v) -> {
            if (k != null) {
                savedDraftSnapshot.put(k.toString(), v);
            }
        });

        attempt.setCompletedAt(now);
        attempt.setAutoClosedByTimeout(false);
        attempt.setDraftAnswers(savedDraftSnapshot);
        if (requiresManualReview) {
            attempt.setScore(0.0);
            attempt.setStatus(QuizAttemptStatus.PENDING_REVIEW);
        } else {
            attempt.setScore(autoTotalScore);
            attempt.setStatus(QuizAttemptStatus.COMPLETED);
        }

        if (activeAttempts.size() > 1) {
            attemptRepository.deleteAll(activeAttempts.subList(1, activeAttempts.size()));
        }
        QuizAttempt saved = attemptRepository.save(attempt);
        if (!requiresManualReview) {
            if (KtScoreCalculator.clearManualKtOverride(student, test, studentKtScoreRepository)) {
                studentRepository.save(student);
            }
            broadcastLeaderboard();
        }
        if (auditService != null) {
            String auditNewValue = requiresManualReview
                    ? "PENDING_REVIEW"
                    : "COMPLETED (score=" + autoTotalScore + ")";
            auditService.logEvent(
                    userId,
                    student.getStudentCode() != null ? student.getStudentCode() : userId.toString(),
                    "STUDENT",
                    "QUIZ_SUBMIT",
                    quizId.toString(),
                    "IN_PROGRESS",
                    auditNewValue,
                    null
            );
        }
        return enrichTimingMetadata(saved, test, now);
    }

    @Transactional
    public QuizQuestion addQuestion(UUID testId, QuizQuestionRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Question payload is required");
        }
        testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));

        String normalizedType = validateAndNormalizeQuestionType(request.type());
        if (request.text() == null || request.text().isBlank()) {
            throw new IllegalArgumentException("Question text is required");
        }
        if (request.points() == null || request.points() < 0) {
            throw new IllegalArgumentException("Points must be non-negative");
        }
        if (request.ordering() == null || request.ordering() < 0) {
            throw new IllegalArgumentException("Ordering must be non-negative");
        }

        QuizQuestion question = QuizQuestion.builder()
                .testId(testId)
                .type(normalizedType)
                .text(request.text().trim())
                .description(normalizeOptionalDescription(request.description()))
                .points(request.points())
                .ordering(request.ordering())
                .build();

        QuizQuestion saved = questionRepository.save(question);
        syncTestQuestionsCount(testId);
        broadcastLeaderboard();
        logStaffAudit(
                "QUIZ_QUESTION_CREATE",
                saved.getId() != null ? saved.getId().toString() : testId.toString(),
                null,
                "testId=" + testId + ", type=" + normalizedType + ", points=" + request.points()
        );
        return saved;
    }

    @Transactional
    public QuizQuestion updateQuestion(UUID questionId, QuizQuestionUpdateRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Question payload is required");
        }
        QuizQuestion question = questionRepository.findById(questionId)
                .orElseThrow(() -> new IllegalArgumentException("Question not found"));

        if (request.testId() != null && !request.testId().equals(question.getTestId())) {
            throw new IllegalArgumentException("Перенос вопроса в другой тест запрещён");
        }

        String oldSummary = "type=" + question.getType() + ", points=" + question.getPoints();

        if (request.type() != null) {
            String normalizedType = validateAndNormalizeQuestionType(request.type());
            if (!normalizedType.equalsIgnoreCase(question.getType())
                    && question.getTestId() != null
                    && attemptRepository.existsByQuizIdAndStatusIn(
                    question.getTestId(),
                    List.of(QuizAttemptStatus.PENDING_REVIEW, QuizAttemptStatus.COMPLETED)
            )) {
                throw new IllegalStateException("Нельзя изменить тип вопроса после того, как студенты уже сдали тест");
            }
            question.setType(normalizedType);
        }
        if (request.text() != null) {
            if (request.text().isBlank()) {
                throw new IllegalArgumentException("Question text is required");
            }
            question.setText(request.text().trim());
        }
        if (request.description() != null) {
            question.setDescription(normalizeOptionalDescription(request.description()));
        }
        if (request.points() != null) {
            if (request.points() < 0) {
                throw new IllegalArgumentException("Points must be non-negative");
            }
            question.setPoints(request.points());
        }
        if (request.ordering() != null) {
            if (request.ordering() < 0) {
                throw new IllegalArgumentException("Ordering must be non-negative");
            }
            question.setOrdering(request.ordering());
        }

        if ("RADIO".equalsIgnoreCase(question.getType())) {
            List<QuizOption> options = new ArrayList<>(optionRepository.findAllByQuestionIdOrderBySequenceOrderAsc(question.getId()));
            options.sort(CANONICAL_OPTION_COMPARATOR);
            boolean foundFirstCorrect = false;
            for (QuizOption opt : options) {
                if (opt.isCorrect()) {
                    if (!foundFirstCorrect) {
                        foundFirstCorrect = true;
                    } else {
                        opt.setCorrect(false);
                        optionRepository.save(opt);
                    }
                }
            }
        }

        QuizQuestion saved = questionRepository.save(question);
        if (saved.getTestId() != null) {
            syncTestQuestionsCount(saved.getTestId());
        }
        broadcastLeaderboard();
        logStaffAudit(
                "QUIZ_QUESTION_UPDATE",
                questionId.toString(),
                oldSummary,
                "type=" + saved.getType() + ", points=" + saved.getPoints()
        );
        return saved;
    }

    @Transactional
    public QuizQuestion updateQuestion(UUID questionId, QuizQuestion questionUpdates) {
        return updateQuestion(
                questionId,
                new QuizQuestionUpdateRequest(
                        questionUpdates.getType(),
                        questionUpdates.getText(),
                        questionUpdates.getPoints(),
                        questionUpdates.getOrdering(),
                        questionUpdates.getTestId(),
                        questionUpdates.getDescription()
                )
        );
    }

    @Transactional
    public void deleteQuestion(UUID questionId) {
        QuizQuestion question = questionRepository.findById(questionId)
                .orElseThrow(() -> new IllegalArgumentException("Question not found"));
        if (answerRepository != null && answerRepository.existsByQuestionId(questionId)) {
            throw new IllegalStateException("Нельзя удалить вопрос, на который уже есть сданные ответы");
        }
        UUID testId = question.getTestId();
        String oldSummary = "testId=" + testId + ", type=" + question.getType() + ", points=" + question.getPoints();
        questionRepository.deleteById(questionId);
        if (testId != null) {
            syncTestQuestionsCount(testId);
        }
        broadcastLeaderboard();
        logStaffAudit("QUIZ_QUESTION_DELETE", questionId.toString(), oldSummary, "DELETED");
    }

    @Transactional
    public QuizOption addOption(UUID questionId, QuizOptionRequest request) {
        if (request == null || request.optionText() == null || request.optionText().isBlank()) {
            throw new IllegalArgumentException("Option text is required");
        }
        QuizQuestion question = questionRepository.findById(questionId)
                .orElseThrow(() -> new IllegalArgumentException("Question not found"));

        if (QuizGradingSupport.isTextQuestion(question)) {
            throw new IllegalArgumentException("Для вопроса со свободным ответом варианты не добавляются");
        }

        if ("SEQUENCE".equalsIgnoreCase(question.getType()) && request.sequenceOrder() == null) {
            throw new IllegalArgumentException("Для вопроса на последовательность необходимо указать порядковый номер варианта (sequenceOrder)");
        }
        if (request.sequenceOrder() != null && request.sequenceOrder() < 0) {
            throw new IllegalArgumentException("sequenceOrder must be non-negative");
        }

        boolean isCorrect = request.resolvedCorrect();
        if (isCorrect) {
            clearOtherCorrectOptionsIfRadio(question, null);
        }

        QuizOption option = QuizOption.builder()
                .questionId(questionId)
                .optionText(request.optionText().trim())
                .isCorrect(isCorrect)
                .sequenceOrder(request.sequenceOrder())
                .build();

        return optionRepository.save(option);
    }

    @Transactional
    public QuizOption updateOption(UUID optionId, QuizOptionUpdateRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Option payload is required");
        }
        QuizOption option = optionRepository.findById(optionId)
                .orElseThrow(() -> new IllegalArgumentException("Option not found"));

        if (request.questionId() != null && !request.questionId().equals(option.getQuestionId())) {
            throw new IllegalArgumentException("Перенос варианта ответа в другой вопрос запрещён");
        }
        if (request.sequenceOrder() != null && request.sequenceOrder() < 0) {
            throw new IllegalArgumentException("sequenceOrder must be non-negative");
        }

        QuizQuestion question = questionRepository.findById(option.getQuestionId())
                .orElseThrow(() -> new IllegalArgumentException("Question not found"));

        if (request.optionText() != null) {
            if (request.optionText().isBlank()) {
                throw new IllegalArgumentException("Option text is required");
            }
            option.setOptionText(request.optionText().trim());
        }
        if (request.sequenceOrder() != null) {
            option.setSequenceOrder(request.sequenceOrder());
        }
        if (request.hasCorrectFlag()) {
            boolean newCorrect = request.resolvedCorrect();
            if (!newCorrect && option.isCorrect() && !"SEQUENCE".equalsIgnoreCase(question.getType())) {
                ensurePublishedGradedQuestionKeepsCorrectOption(question, option.getId());
            }
            option.setCorrect(newCorrect);
        }
        if (option.isCorrect()) {
            clearOtherCorrectOptionsIfRadio(question, option.getId());
        }

        return optionRepository.save(option);
    }

    @Transactional
    public QuizOption updateOption(UUID optionId, QuizOption optionUpdates) {
        return updateOption(
                optionId,
                new QuizOptionUpdateRequest(
                        optionUpdates.getOptionText(),
                        optionUpdates.isCorrect(),
                        null,
                        optionUpdates.getSequenceOrder(),
                        optionUpdates.getQuestionId()
                )
        );
    }

    @Transactional
    public void deleteOption(UUID optionId) {
        QuizOption option = optionRepository.findById(optionId)
                .orElseThrow(() -> new IllegalArgumentException("Option not found"));
        if (option.getQuestionId() != null) {
            questionRepository.findById(option.getQuestionId()).ifPresent(question -> {
                if (question.getPoints() != null && question.getPoints() > 0 && question.getTestId() != null) {
                    boolean published = testRepository.findById(question.getTestId())
                            .map(t -> t.getStatus() == TestStatus.PUBLISHED)
                            .orElse(false);
                    if (published) {
                        List<QuizOption> remaining = optionRepository.findAllByQuestionIdIn(List.of(question.getId())).stream()
                                .filter(o -> !optionId.equals(o.getId()))
                                .toList();
                        if (QuizGradingSupport.isTextQuestion(question)) {
                            // Options are unused for free-text questions
                        } else if ("SEQUENCE".equalsIgnoreCase(question.getType())) {
                            if (remaining.size() < 2) {
                                throw new IllegalStateException("Нельзя удалить вариант: у вопроса SEQUENCE опубликованного теста должно быть минимум 2 варианта");
                            }
                        } else if (option.isCorrect() && remaining.stream().noneMatch(QuizOption::isCorrect)) {
                            throw new IllegalStateException("Нельзя удалить единственный верный вариант ответа у вопроса опубликованного теста");
                        }
                    }
                }
            });
        }
        optionRepository.deleteById(optionId);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getQuestionsForCaller(UUID testId, User user) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));

        if (!isAdminOrInstructor(user)) {
            if (test.getStatus() != TestStatus.PUBLISHED) {
                throw new IllegalStateException("Тест ещё не опубликован");
            }
            UUID resolvedUserId = resolveUserId(user);
            if (resolvedUserId == null) {
                throw new IllegalStateException("Для просмотра вопросов необходимо начать попытку прохождения теста");
            }
            Student student = studentRepository.findByUserId(resolvedUserId)
                    .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));
            validateStudentCanParticipateInQuiz(student);
            if (!AudienceScope.isTestVisibleToStudent(test, AudienceScope.resolveFromStudent(student, null))) {
                throw new AccessDeniedException("Тест недоступен для вашей группы");
            }

            QuizAttempt activeAttempt = attemptRepository.findAllByQuizIdAndStudentId(testId, student.getId()).stream()
                    .filter(a -> a.getStatus() == QuizAttemptStatus.IN_PROGRESS)
                    .min(Comparator.comparing(QuizAttempt::getStartedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                    .orElseThrow(() -> new IllegalStateException("Для просмотра вопросов необходимо начать попытку прохождения теста"));
            if (isAttemptExpired(test, activeAttempt, Instant.now(), 0L)) {
                throw new IllegalStateException("Время на прохождение теста истекло");
            }
            UUID shuffleSeedId = activeAttempt.getId() != null ? activeAttempt.getId() : student.getId();
            return getQuestionsWithOptionsInternal(testId, shuffleSeedId);
        }
        return getQuestionsWithOptionsInternal(testId, null);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getQuestionsWithOptions(UUID testId) {
        testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        return getQuestionsWithOptionsInternal(testId, null);
    }

    @Transactional(readOnly = true)
    public List<QuizQuestionWithOptionsAdminResponse> getAdminQuestionsWithOptions(UUID testId) {
        return getQuestionsWithOptions(testId).stream().map(entry -> {
            QuizQuestion q = (QuizQuestion) entry.get("question");
            @SuppressWarnings("unchecked")
            List<QuizOption> opts = (List<QuizOption>) entry.get("options");
            List<QuizOptionAdminResponse> optionDtos = opts == null
                    ? Collections.emptyList()
                    : opts.stream().map(QuizOptionAdminResponse::from).toList();
            return new QuizQuestionWithOptionsAdminResponse(
                    QuizQuestionAdminResponse.from(q),
                    optionDtos
            );
        }).toList();
    }

    private List<Map<String, Object>> getQuestionsWithOptionsInternal(UUID testId, UUID shuffleSeedId) {
        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(testId);
        List<UUID> qIds = questions.stream().map(QuizQuestion::getId).collect(Collectors.toList());
        List<QuizOption> allOptions = qIds.isEmpty() ? Collections.emptyList() : optionRepository.findAllByQuestionIdIn(qIds);

        return questions.stream().map(q -> {
            List<QuizOption> options = allOptions.stream()
                    .filter(o -> o.getQuestionId().equals(q.getId()))
                    .collect(Collectors.toCollection(ArrayList::new));

            options.sort(CANONICAL_OPTION_COMPARATOR);

            if ("SEQUENCE".equalsIgnoreCase(q.getType()) && shuffleSeedId != null && options.size() > 1) {
                List<QuizOption> canonicalOrder = List.copyOf(options);
                long seed = shuffleSeedId.getMostSignificantBits()
                        ^ Long.rotateLeft(shuffleSeedId.getLeastSignificantBits(), 13)
                        ^ Long.rotateLeft(q.getId().getMostSignificantBits(), 29)
                        ^ Long.rotateLeft(q.getId().getLeastSignificantBits(), 47);
                Collections.shuffle(options, new Random(seed));
                if (options.equals(canonicalOrder)) {
                    Collections.rotate(options, 1);
                }
            }

            Map<String, Object> map = new HashMap<>();
            map.put("question", q);
            map.put("options", options);
            return map;
        }).collect(Collectors.toList());
    }

    private void validateStudentCanParticipateInQuiz(Student student) {
        if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
            throw new IllegalStateException("Прохождение теста недоступно: ваша учётная запись ожидает подтверждения преподавателем");
        }
        if (student.getStatus() == StudentStatus.BLOCKED || student.getStatus() == StudentStatus.DISQUALIFIED) {
            throw new IllegalStateException("Прохождение теста недоступно: учётная запись заблокирована или дисквалифицирована");
        }
    }

    private void ensurePublishedGradedQuestionKeepsCorrectOption(QuizQuestion question, UUID excludedOptionId) {
        if (QuizGradingSupport.isTextQuestion(question) || question.getPoints() == null || question.getPoints() <= 0 || question.getTestId() == null) {
            return;
        }
        boolean published = testRepository.findById(question.getTestId())
                .map(t -> t.getStatus() == TestStatus.PUBLISHED)
                .orElse(false);
        if (!published) {
            return;
        }
        boolean hasAnotherCorrect = optionRepository.findAllByQuestionIdIn(List.of(question.getId())).stream()
                .anyMatch(o -> !Objects.equals(o.getId(), excludedOptionId) && o.isCorrect());
        if (!hasAnotherCorrect) {
            throw new IllegalStateException("Нельзя снять отметку с единственного верного ответа у вопроса опубликованного теста");
        }
    }

    private List<String> normalizeAnswerValues(List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyList();
        }
        if (raw.size() > MAX_OPTIONS_PER_ANSWER) {
            throw new IllegalArgumentException("Слишком много вариантов ответа для одного вопроса");
        }
        return raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> s.toLowerCase(Locale.ROOT))
                .toList();
    }

    private double persistAndGradeAttemptAnswers(
            QuizAttempt attempt,
            List<QuizQuestion> questions,
            List<QuizOption> options,
            Map<UUID, List<String>> answerMap,
            boolean strictRadioLimit
    ) {
        double totalScore = 0.0;
        Map<UUID, QuizAttemptAnswer> existingByQuestionId = new HashMap<>();
        if (answerRepository != null && attempt.getId() != null) {
            for (QuizAttemptAnswer existing : answerRepository.findAllByAttemptId(attempt.getId())) {
                if (existing != null && existing.getQuestionId() != null) {
                    existingByQuestionId.put(existing.getQuestionId(), existing);
                }
            }
        }
        List<QuizAttemptAnswer> toSave = new ArrayList<>();
        for (QuizQuestion q : questions) {
            List<String> studentAnswer = answerMap.getOrDefault(q.getId(), Collections.emptyList());
            if (studentAnswer == null) {
                studentAnswer = Collections.emptyList();
            }
            List<QuizOption> qOptions = options.stream()
                    .filter(o -> o.getQuestionId().equals(q.getId()))
                    .sorted(CANONICAL_OPTION_COMPARATOR)
                    .toList();

            QuizGradingSupport.AutoGradeResult grade = QuizGradingSupport.gradeQuestion(q, qOptions, studentAnswer, strictRadioLimit);
            totalScore += grade.points();

            if (answerRepository != null && attempt.getId() != null) {
                QuizAttemptAnswer row = existingByQuestionId.getOrDefault(
                        q.getId(),
                        QuizAttemptAnswer.builder()
                                .attemptId(attempt.getId())
                                .questionId(q.getId())
                                .build()
                );
                if (QuizGradingSupport.isTextQuestion(q)) {
                    row.setSelectedOptionIds(new ArrayList<>());
                    row.setTextAnswer(studentAnswer.isEmpty() ? null : studentAnswer.get(0));
                    row.setAutoIsCorrect(null);
                    row.setAutoPoints(0.0);
                    row.setAwardedPoints(0.0);
                    row.setManualIsCorrect(null);
                    row.setManuallyGraded(false);
                } else {
                    row.setSelectedOptionIds(new ArrayList<>(studentAnswer));
                    row.setTextAnswer(null);
                    row.setAutoIsCorrect(grade.isCorrect());
                    row.setAutoPoints(grade.points());
                    row.setAwardedPoints(grade.points());
                    row.setManualIsCorrect(null);
                    row.setManuallyGraded(false);
                }
                toSave.add(row);
            }
        }
        if (answerRepository != null && !toSave.isEmpty()) {
            answerRepository.saveAll(toSave);
        }
        return KtScoreCalculator.roundToTwoDecimals(totalScore);
    }

    private static String normalizeOptionalDescription(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String validateAndNormalizeQuestionType(String type) {
        if (type == null || type.isBlank()) {
            throw new IllegalArgumentException("Question type is required");
        }
        String normalized = type.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_QUESTION_TYPES.contains(normalized)) {
            throw new IllegalArgumentException("Unsupported question type: " + type);
        }
        return normalized;
    }

    private void clearOtherCorrectOptionsIfRadio(QuizQuestion question, UUID keepOptionId) {
        if (!"RADIO".equalsIgnoreCase(question.getType())) {
            return;
        }
        List<QuizOption> existingOptions = optionRepository.findAllByQuestionIdOrderBySequenceOrderAsc(question.getId());
        for (QuizOption other : existingOptions) {
            if ((keepOptionId == null || !other.getId().equals(keepOptionId)) && other.isCorrect()) {
                other.setCorrect(false);
                optionRepository.save(other);
            }
        }
    }

    private void syncTestQuestionsCount(UUID testId) {
        testRepository.findById(testId).ifPresent(test -> {
            int count = questionRepository.findAllByTestIdOrderByOrderingAsc(testId).size();
            test.setQuestionsCount(count);
            testRepository.save(test);
        });
    }

    public void autoSubmitExpired() {
        List<QuizAttempt> activeAttempts = attemptRepository.findAllByStatus(QuizAttemptStatus.IN_PROGRESS);
        if (activeAttempts.isEmpty()) {
            return;
        }
        Instant now = Instant.now();

        Set<UUID> quizIds = activeAttempts.stream()
                .map(QuizAttempt::getQuizId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Test> testsById = testRepository.findAllById(quizIds).stream()
                .collect(Collectors.toMap(Test::getId, t -> t, (a, b) -> a));

        List<QuizAttempt> expiredCandidates = activeAttempts.stream()
                .filter(attempt -> {
                    Test test = testsById.get(attempt.getQuizId());
                    return test != null && isAttemptExpired(test, attempt, now, SCHEDULER_EXPIRY_GRACE_SECONDS);
                })
                .toList();
        if (expiredCandidates.isEmpty()) {
            return;
        }

        Set<UUID> studentIds = expiredCandidates.stream()
                .map(QuizAttempt::getStudentId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Student> studentsById = studentRepository.findAllById(studentIds).stream()
                .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));

        AtomicInteger closedCount = new AtomicInteger(0);
        TransactionTemplate txTemplate = null;
        if (transactionManager != null) {
            txTemplate = new TransactionTemplate(transactionManager);
            txTemplate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        }

        for (QuizAttempt candidate : expiredCandidates) {
            Test test = testsById.get(candidate.getQuizId());
            Student student = studentsById.get(candidate.getStudentId());
            UUID userId = student != null ? student.getUserId() : null;

            Runnable closeTask = () -> {
                QuizAttempt locked = candidate.getId() != null
                        ? attemptRepository.findByIdWithLock(candidate.getId()).orElse(null)
                        : candidate;
                if (locked == null || locked.getStatus() != QuizAttemptStatus.IN_PROGRESS) {
                    return;
                }
                if (!isAttemptExpired(test, locked, now, SCHEDULER_EXPIRY_GRACE_SECONDS)) {
                    return;
                }
                completeExpiredAttempt(locked, test, now, userId, false);
                closedCount.incrementAndGet();
            };

            if (txTemplate != null) {
                txTemplate.executeWithoutResult(status -> closeTask.run());
            } else {
                closeTask.run();
            }
        }

        if (closedCount.get() > 0) {
            broadcastLeaderboard();
        }
    }

    public static boolean isAttemptExpired(Test test, QuizAttempt attempt, Instant now, long graceSeconds) {
        if (test == null || attempt == null || attempt.getStartedAt() == null) {
            return false;
        }
        Integer configuredLimit = test.getTimeLimitMinutes();
        if (configuredLimit == null || configuredLimit <= 0) {
            return false;
        }
        Instant deadline = attempt.getStartedAt()
                .plus(configuredLimit, ChronoUnit.MINUTES)
                .plusSeconds(Math.max(0L, graceSeconds));
        return now.isAfter(deadline);
    }

    private QuizAttempt enrichTimingMetadata(QuizAttempt attempt, Test test, Instant now) {
        if (attempt == null) {
            return null;
        }
        attempt.setServerNow(now);
        if (attempt.getStatus() == QuizAttemptStatus.COMPLETED
                || attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW) {
            attempt.setRemainingSeconds(0L);
            return attempt;
        }
        if (test != null
                && test.getTimeLimitMinutes() != null
                && test.getTimeLimitMinutes() > 0
                && attempt.getStartedAt() != null) {
            Instant deadline = attempt.getStartedAt().plus(test.getTimeLimitMinutes(), ChronoUnit.MINUTES);
            long remaining = Math.max(0L, ChronoUnit.SECONDS.between(now, deadline));
            attempt.setRemainingSeconds(remaining);
        } else {
            attempt.setRemainingSeconds(null);
        }
        return attempt;
    }

    private QuizAttempt completeExpiredAttempt(
            QuizAttempt attempt,
            Test test,
            Instant now,
            UUID userId,
            boolean broadcastImmediately
    ) {
        double finalScore = attempt.getScore() != null ? attempt.getScore() : 0.0;
        boolean requiresManualReview = false;
        if (test != null && test.getId() != null) {
            List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(test.getId());
            requiresManualReview = questions.stream().anyMatch(QuizGradingSupport::isTextQuestion);
            Map<UUID, QuizQuestion> questionsById = questions.stream()
                    .filter(q -> q != null && q.getId() != null)
                    .collect(Collectors.toMap(QuizQuestion::getId, q -> q, (a, b) -> a));

            Map<UUID, List<String>> parsedDraft = new HashMap<>();
            if (attempt.getDraftAnswers() != null && !attempt.getDraftAnswers().isEmpty()) {
                for (Map.Entry<String, List<String>> entry : attempt.getDraftAnswers().entrySet()) {
                    if (entry.getKey() == null) {
                        continue;
                    }
                    try {
                        UUID qId = UUID.fromString(entry.getKey().trim());
                        QuizQuestion q = questionsById.get(qId);
                        parsedDraft.put(qId, QuizGradingSupport.normalizeAnswerForQuestion(q, entry.getValue(), false));
                    } catch (IllegalArgumentException ignored) {
                        // Ignore malformed draft question key
                    }
                }
            }
            if (!questions.isEmpty()) {
                List<UUID> qIds = questions.stream().map(QuizQuestion::getId).toList();
                List<QuizOption> options = qIds.isEmpty()
                        ? Collections.emptyList()
                        : optionRepository.findAllByQuestionIdIn(qIds);
                finalScore = persistAndGradeAttemptAnswers(attempt, questions, options, parsedDraft, false);
            }
        }

        if (requiresManualReview) {
            attempt.setScore(0.0);
            attempt.setStatus(QuizAttemptStatus.PENDING_REVIEW);
        } else {
            attempt.setScore(finalScore);
            attempt.setStatus(QuizAttemptStatus.COMPLETED);
        }
        attempt.setCompletedAt(now);
        attempt.setAutoClosedByTimeout(true);
        QuizAttempt saved = attemptRepository.save(attempt);
        if (!requiresManualReview && attempt.getStudentId() != null) {
            studentRepository.findById(attempt.getStudentId()).ifPresent(student -> {
                if (KtScoreCalculator.clearManualKtOverride(student, test, studentKtScoreRepository)) {
                    studentRepository.save(student);
                }
            });
        }
        if (broadcastImmediately && !requiresManualReview) {
            broadcastLeaderboard();
        }
        if (auditService != null) {
            String auditVal = requiresManualReview
                    ? "PENDING_REVIEW"
                    : "COMPLETED (score=" + saved.getScore() + ")";
            auditService.logEvent(
                    userId,
                    "SYSTEM",
                    "SYSTEM",
                    "QUIZ_AUTO_SUBMIT",
                    saved.getQuizId().toString(),
                    "IN_PROGRESS",
                    auditVal,
                    null
            );
        }
        return saved;
    }

    private List<String> normalizeAnswerValuesSafe(List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyList();
        }
        return raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .limit(MAX_OPTIONS_PER_ANSWER)
                .map(s -> s.toLowerCase(Locale.ROOT))
                .toList();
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
}
