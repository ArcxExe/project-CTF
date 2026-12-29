package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentKtScoreRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.tests.dto.AdminQuizAnswerReviewItem;
import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptReviewResponse;
import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptSummaryResponse;
import com.arcx.ctfplatform.tests.dto.GrantAttemptRequest;
import com.arcx.ctfplatform.tests.dto.QuizOptionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizReviewUpdateRequest;
import com.arcx.ctfplatform.tests.dto.StudentQuizAnswerReviewItem;
import com.arcx.ctfplatform.tests.dto.StudentQuizReviewResponse;
import com.arcx.ctfplatform.tests.dto.TestStudentAttemptGrantResponse;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptAnswer;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStudentAttemptGrant;
import com.arcx.ctfplatform.tests.repository.QuizAttemptAnswerRepository;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class QuizReviewService {

    private final QuizAttemptRepository attemptRepository;
    private final QuizAttemptAnswerRepository answerRepository;
    private final QuizQuestionRepository questionRepository;
    private final QuizOptionRepository optionRepository;
    private final TestRepository testRepository;
    private final StudentRepository studentRepository;
    private final UserRepository userRepository;
    private final LeaderboardService leaderboardService;
    private final AuditService auditService;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    @Autowired(required = false)
    private TestStudentAttemptGrantRepository attemptGrantRepository;

    @Autowired(required = false)
    private StudentKtScoreRepository studentKtScoreRepository;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public void setAttemptGrantRepository(TestStudentAttemptGrantRepository attemptGrantRepository) {
        this.attemptGrantRepository = attemptGrantRepository;
    }

    public void setStudentKtScoreRepository(StudentKtScoreRepository studentKtScoreRepository) {
        this.studentKtScoreRepository = studentKtScoreRepository;
    }

    public static boolean areAnswersVisible(Test test, Instant now) {
        if (test == null) {
            return true;
        }
        if (!test.isShowAnswersAfterSubmit()) {
            return false;
        }
        Instant effectiveNow = now != null ? now : Instant.now();
        return test.getAnswersVisibleUntil() == null || !effectiveNow.isAfter(test.getAnswersVisibleUntil());
    }

    @Autowired
    public QuizReviewService(
            QuizAttemptRepository attemptRepository,
            QuizAttemptAnswerRepository answerRepository,
            QuizQuestionRepository questionRepository,
            QuizOptionRepository optionRepository,
            TestRepository testRepository,
            StudentRepository studentRepository,
            @Autowired(required = false) UserRepository userRepository,
            @Autowired(required = false) LeaderboardService leaderboardService,
            @Autowired(required = false) AuditService auditService
    ) {
        this.attemptRepository = attemptRepository;
        this.answerRepository = answerRepository;
        this.questionRepository = questionRepository;
        this.optionRepository = optionRepository;
        this.testRepository = testRepository;
        this.studentRepository = studentRepository;
        this.userRepository = userRepository;
        this.leaderboardService = leaderboardService;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public Map<UUID, Long> getPendingReviewCounts() {
        List<Object[]> rows = attemptRepository.countGroupedByQuizIdForStatus(QuizAttemptStatus.PENDING_REVIEW);
        Map<UUID, Long> result = new HashMap<>();
        if (rows != null) {
            for (Object[] row : rows) {
                if (row != null && row.length >= 2 && row[0] instanceof UUID quizId && row[1] instanceof Number cnt) {
                    result.put(quizId, cnt.longValue());
                }
            }
        }
        return result;
    }

    @Transactional(readOnly = true)
    public List<AdminQuizAttemptSummaryResponse> listAttemptsForTest(
            UUID testId,
            String statusFilter,
            UUID groupId,
            String search
    ) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));

        List<QuizAttemptStatus> targetStatuses = resolveTargetStatuses(statusFilter);
        List<QuizAttempt> attempts = attemptRepository.findAllByQuizIdAndStatusIn(testId, targetStatuses);
        if (attempts.isEmpty()) {
            return Collections.emptyList();
        }

        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(testId);
        double maxScore = KtScoreCalculator.roundToTwoDecimals(
                questions.stream().mapToDouble(q -> q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0).sum()
        );
        List<UUID> textQuestionIds = questions.stream()
                .filter(QuizGradingSupport::isTextQuestion)
                .map(QuizQuestion::getId)
                .filter(Objects::nonNull)
                .toList();

        Set<UUID> studentIds = attempts.stream()
                .map(QuizAttempt::getStudentId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Student> studentsById = studentIds.isEmpty()
                ? Collections.emptyMap()
                : studentRepository.findAllById(studentIds).stream()
                        .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));

        Set<UUID> reviewerIds = attempts.stream()
                .map(QuizAttempt::getReviewedBy)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, User> usersById = loadUsersById(reviewerIds);

        List<UUID> attemptIds = attempts.stream().map(QuizAttempt::getId).filter(Objects::nonNull).toList();
        Map<UUID, Map<UUID, QuizAttemptAnswer>> answersByAttempt = new HashMap<>();
        if (!attemptIds.isEmpty()) {
            for (QuizAttemptAnswer ans : answerRepository.findAllByAttemptIdIn(attemptIds)) {
                if (ans != null && ans.getAttemptId() != null && ans.getQuestionId() != null) {
                    answersByAttempt
                            .computeIfAbsent(ans.getAttemptId(), k -> new HashMap<>())
                            .put(ans.getQuestionId(), ans);
                }
            }
        }

        List<QuizAttempt> allSubmittedAttempts = attemptRepository.findAllByQuizIdAndStatusIn(
                testId,
                List.of(QuizAttemptStatus.COMPLETED, QuizAttemptStatus.PENDING_REVIEW)
        );
        Map<UUID, Long> usedAttemptsByStudent = allSubmittedAttempts.stream()
                .filter(a -> a != null && a.getStudentId() != null)
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId, Collectors.counting()));
        Map<UUID, Integer> extraByStudent = attemptGrantRepository != null
                ? attemptGrantRepository.findAllByTestId(testId).stream()
                        .filter(g -> g != null && g.getStudentId() != null)
                        .collect(Collectors.toMap(
                                TestStudentAttemptGrant::getStudentId,
                                g -> Math.max(0, g.getExtraAttempts()),
                                Integer::max
                        ))
                : Collections.emptyMap();
        int baseMaxAttempts = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;

        String normalizedSearch = search != null && !search.isBlank()
                ? search.trim().toLowerCase(Locale.ROOT)
                : null;

        List<AdminQuizAttemptSummaryResponse> result = new ArrayList<>();
        for (QuizAttempt attempt : attempts) {
            Student student = studentsById.get(attempt.getStudentId());
            if (groupId != null) {
                if (student == null || !groupId.equals(student.getGroupId())) {
                    continue;
                }
            }
            String studentName = student != null ? student.getFullName() : "Студент";
            String studentCode = student != null ? student.getStudentCode() : "";
            if (normalizedSearch != null) {
                boolean nameMatches = studentName.toLowerCase(Locale.ROOT).contains(normalizedSearch);
                boolean codeMatches = studentCode != null && studentCode.toLowerCase(Locale.ROOT).contains(normalizedSearch);
                if (!nameMatches && !codeMatches) {
                    continue;
                }
            }

            AcademicGroup group = student != null ? student.getAcademicGroup() : null;
            String groupName = group != null && group.getName() != null ? group.getName() : "";

            Map<UUID, QuizAttemptAnswer> attemptAnswers = answersByAttempt.getOrDefault(attempt.getId(), Collections.emptyMap());
            int ungradedTextCount = 0;
            for (UUID textQId : textQuestionIds) {
                QuizAttemptAnswer ans = attemptAnswers.get(textQId);
                if (ans == null || !ans.isManuallyGraded()) {
                    ungradedTextCount++;
                }
            }

            User reviewer = attempt.getReviewedBy() != null ? usersById.get(attempt.getReviewedBy()) : null;
            Double displayScore = attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW
                    ? null
                    : KtScoreCalculator.roundToTwoDecimals(attempt.getScore() != null ? attempt.getScore() : 0.0);

            int extraAttempts = extraByStudent.getOrDefault(attempt.getStudentId(), 0);
            int allowedAttempts = baseMaxAttempts + extraAttempts;
            int usedAttempts = usedAttemptsByStudent.getOrDefault(attempt.getStudentId(), 0L).intValue();
            int attemptNum = attempt.getAttemptNumber() != null && attempt.getAttemptNumber() >= 1
                    ? attempt.getAttemptNumber()
                    : 1;

            result.add(new AdminQuizAttemptSummaryResponse(
                    attempt.getId(),
                    attempt.getQuizId(),
                    attempt.getStudentId(),
                    studentName,
                    studentCode,
                    groupName,
                    attempt.getStatus(),
                    attempt.getStartedAt(),
                    attempt.getCompletedAt(),
                    attempt.isAutoClosedByTimeout(),
                    displayScore,
                    maxScore,
                    questions.size(),
                    textQuestionIds.size(),
                    ungradedTextCount,
                    formatUserName(reviewer),
                    attempt.getReviewedAt(),
                    hasManualKtOverride(test, student),
                    attemptNum,
                    usedAttempts,
                    allowedAttempts,
                    extraAttempts
            ));
        }

        result.sort((a, b) -> {
            boolean aPending = a.status() == QuizAttemptStatus.PENDING_REVIEW;
            boolean bPending = b.status() == QuizAttemptStatus.PENDING_REVIEW;
            if (aPending != bPending) {
                return aPending ? -1 : 1;
            }
            int timeCmp = aPending
                    ? compareInstants(a.completedAt(), b.completedAt(), true)
                    : compareInstants(a.completedAt(), b.completedAt(), false);
            if (timeCmp != 0) {
                return timeCmp;
            }
            return Integer.compare(b.attemptNumber(), a.attemptNumber());
        });

        return result;
    }

    @Transactional(readOnly = true)
    public AdminQuizAttemptReviewResponse getAttemptReview(UUID attemptId) {
        QuizAttempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new IllegalArgumentException("Попытка не найдена"));
        if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Попытка ещё не завершена студентом");
        }

        Test test = testRepository.findById(attempt.getQuizId())
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        Student student = studentRepository.findById(attempt.getStudentId()).orElse(null);

        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(test.getId());
        List<UUID> qIds = questions.stream().map(QuizQuestion::getId).filter(Objects::nonNull).toList();
        Map<UUID, List<QuizOption>> optionsByQuestion = loadOptionsByQuestion(qIds);

        Map<UUID, QuizAttemptAnswer> existingAnswers = answerRepository.findAllByAttemptId(attemptId).stream()
                .filter(a -> a != null && a.getQuestionId() != null)
                .collect(Collectors.toMap(QuizAttemptAnswer::getQuestionId, a -> a, (a, b) -> b));

        Set<UUID> userIdsToLoad = new HashSet<>();
        if (attempt.getReviewedBy() != null) {
            userIdsToLoad.add(attempt.getReviewedBy());
        }
        for (QuizAttemptAnswer a : existingAnswers.values()) {
            if (a.getGradedBy() != null) {
                userIdsToLoad.add(a.getGradedBy());
            }
        }
        Map<UUID, User> usersById = loadUsersById(userIdsToLoad);

        List<AdminQuizAnswerReviewItem> items = new ArrayList<>();
        double maxScore = 0.0;
        int ungradedTextCount = 0;

        for (QuizQuestion q : questions) {
            double qPoints = q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0;
            maxScore += qPoints;

            List<QuizOption> qOptions = optionsByQuestion.getOrDefault(q.getId(), Collections.emptyList());
            List<QuizOptionAdminResponse> optionDtos = qOptions.stream().map(QuizOptionAdminResponse::from).toList();

            QuizAttemptAnswer ans = existingAnswers.get(q.getId());
            if (ans == null) {
                ans = synthesizeAnswerFromDraft(attempt, q, qOptions);
            }

            if (QuizGradingSupport.isTextQuestion(q) && !ans.isManuallyGraded()) {
                ungradedTextCount++;
            }

            User grader = ans.getGradedBy() != null ? usersById.get(ans.getGradedBy()) : null;
            items.add(new AdminQuizAnswerReviewItem(
                    q.getId(),
                    q.getType(),
                    q.getText(),
                    q.getDescription(),
                    qPoints,
                    q.getOrdering() != null ? q.getOrdering() : 0,
                    optionDtos,
                    ans.getSelectedOptionIds() != null ? List.copyOf(ans.getSelectedOptionIds()) : Collections.emptyList(),
                    ans.getTextAnswer(),
                    ans.getAutoIsCorrect(),
                    KtScoreCalculator.roundToTwoDecimals(ans.getAutoPoints() != null ? ans.getAutoPoints() : 0.0),
                    ans.getManualIsCorrect(),
                    KtScoreCalculator.roundToTwoDecimals(ans.getAwardedPoints() != null ? ans.getAwardedPoints() : 0.0),
                    ans.isManuallyGraded(),
                    ans.getManualComment(),
                    formatUserName(grader),
                    ans.getGradedAt()
            ));
        }

        AcademicGroup group = student != null ? student.getAcademicGroup() : null;
        User reviewer = attempt.getReviewedBy() != null ? usersById.get(attempt.getReviewedBy()) : null;
        Double displayScore = attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW
                ? null
                : KtScoreCalculator.roundToTwoDecimals(attempt.getScore() != null ? attempt.getScore() : 0.0);

        int baseMaxAttempts = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;
        int extraAttempts = attemptGrantRepository != null && attempt.getStudentId() != null
                ? attemptGrantRepository.findByTestIdAndStudentId(test.getId(), attempt.getStudentId())
                        .map(g -> Math.max(0, g.getExtraAttempts()))
                        .orElse(0)
                : 0;
        int allowedAttempts = baseMaxAttempts + extraAttempts;
        int usedAttempts = attempt.getStudentId() != null
                ? (int) attemptRepository.findAllByQuizIdAndStudentId(test.getId(), attempt.getStudentId()).stream()
                        .filter(a -> a != null && (a.getStatus() == QuizAttemptStatus.COMPLETED
                                || a.getStatus() == QuizAttemptStatus.PENDING_REVIEW))
                        .count()
                : 1;
        int attemptNum = attempt.getAttemptNumber() != null && attempt.getAttemptNumber() >= 1
                ? attempt.getAttemptNumber()
                : 1;

        return new AdminQuizAttemptReviewResponse(
                attempt.getId(),
                attempt.getQuizId(),
                test.getTitle(),
                test.getEffectiveKtNumber(),
                attempt.getStudentId(),
                student != null ? student.getFullName() : "Студент",
                student != null ? student.getStudentCode() : "",
                group != null && group.getName() != null ? group.getName() : "",
                attempt.getStatus(),
                attempt.getStartedAt(),
                attempt.getCompletedAt(),
                attempt.isAutoClosedByTimeout(),
                displayScore,
                KtScoreCalculator.roundToTwoDecimals(maxScore),
                formatUserName(reviewer),
                attempt.getReviewedAt(),
                attempt.getReviewComment(),
                hasManualKtOverride(test, student),
                ungradedTextCount,
                items,
                attemptNum,
                Math.max(1, usedAttempts),
                allowedAttempts,
                extraAttempts
        );
    }

    @Transactional
    public AdminQuizAttemptReviewResponse reviewAttempt(
            UUID attemptId,
            QuizReviewUpdateRequest request,
            User reviewer
    ) {
        if (request == null) {
            throw new IllegalArgumentException("Тело запроса на проверку обязательно");
        }
        QuizAttempt attempt = attemptRepository.findByIdWithLock(attemptId)
                .orElseThrow(() -> new IllegalArgumentException("Попытка не найдена"));
        if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
            throw new IllegalStateException("Попытка ещё не завершена студентом");
        }

        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(attempt.getQuizId());
        Map<UUID, QuizQuestion> questionsById = questions.stream()
                .filter(q -> q != null && q.getId() != null)
                .collect(Collectors.toMap(QuizQuestion::getId, q -> q, (a, b) -> a));
        List<UUID> qIds = new ArrayList<>(questionsById.keySet());
        Map<UUID, List<QuizOption>> optionsByQuestion = loadOptionsByQuestion(qIds);

        Map<UUID, QuizAttemptAnswer> answersByQuestion = new HashMap<>();
        for (QuizAttemptAnswer existing : answerRepository.findAllByAttemptId(attemptId)) {
            if (existing != null && existing.getQuestionId() != null) {
                answersByQuestion.put(existing.getQuestionId(), existing);
            }
        }
        for (QuizQuestion q : questions) {
            answersByQuestion.computeIfAbsent(
                    q.getId(),
                    id -> synthesizeAnswerFromDraft(attempt, q, optionsByQuestion.getOrDefault(id, Collections.emptyList()))
            );
        }

        Instant now = Instant.now();
        UUID reviewerId = reviewer != null ? reviewer.getId() : null;

        if (request.answers() != null) {
            for (QuizReviewUpdateRequest.AnswerGradeItem item : request.answers()) {
                if (item == null || item.questionId() == null) {
                    continue;
                }
                QuizQuestion q = questionsById.get(item.questionId());
                if (q == null) {
                    throw new IllegalArgumentException("Вопрос не принадлежит данному тесту: " + item.questionId());
                }
                if (item.awardedPoints() != null) {
                    double pts = item.awardedPoints();
                    if (Double.isNaN(pts) || Double.isInfinite(pts) || pts < 0.0) {
                        throw new IllegalArgumentException("Баллы за ответ должны быть конечным неотрицательным числом");
                    }
                }

                QuizAttemptAnswer ans = answersByQuestion.get(q.getId());
                double qPoints = q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0;

                if (item.awardedPoints() != null) {
                    double rounded = KtScoreCalculator.roundToTwoDecimals(item.awardedPoints());
                    ans.setAwardedPoints(rounded);
                    ans.setManualIsCorrect(item.isCorrect() != null ? item.isCorrect() : (rounded > 0.0));
                    ans.setManuallyGraded(true);
                    ans.setGradedBy(reviewerId);
                    ans.setGradedAt(now);
                } else if (item.isCorrect() != null) {
                    ans.setManualIsCorrect(item.isCorrect());
                    ans.setAwardedPoints(item.isCorrect() ? KtScoreCalculator.roundToTwoDecimals(qPoints) : 0.0);
                    ans.setManuallyGraded(true);
                    ans.setGradedBy(reviewerId);
                    ans.setGradedAt(now);
                }

                if (item.comment() != null) {
                    ans.setManualComment(trimOrNull(item.comment()));
                }
            }
        }

        boolean effectiveFinalize = request.finalizeReview() || attempt.getStatus() == QuizAttemptStatus.COMPLETED;
        if (effectiveFinalize) {
            boolean hasUngradedText = questions.stream()
                    .filter(QuizGradingSupport::isTextQuestion)
                    .anyMatch(q -> {
                        QuizAttemptAnswer ans = answersByQuestion.get(q.getId());
                        return ans == null || !ans.isManuallyGraded();
                    });
            if (hasUngradedText) {
                throw new IllegalStateException("Оцените все вопросы со свободным ответом перед завершением проверки");
            }
        }

        answerRepository.saveAll(answersByQuestion.values());

        String oldSummary = attempt.getStatus() + " (score=" + (attempt.getScore() != null ? attempt.getScore() : 0.0) + ")";
        QuizAttemptStatus previousStatus = attempt.getStatus();
        Double previousScore = attempt.getScore();
        String previousComment = attempt.getReviewComment();
        if (request.reviewComment() != null) {
            attempt.setReviewComment(trimOrNull(request.reviewComment()));
        }

        if (effectiveFinalize) {
            double totalScore = questions.stream()
                    .map(q -> answersByQuestion.get(q.getId()))
                    .filter(Objects::nonNull)
                    .mapToDouble(a -> a.getAwardedPoints() != null ? a.getAwardedPoints() : 0.0)
                    .sum();
            double roundedTotal = KtScoreCalculator.roundToTwoDecimals(totalScore);
            double maxScore = KtScoreCalculator.roundToTwoDecimals(
                    questions.stream()
                            .mapToDouble(q -> q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0)
                            .sum()
            );

            attempt.setStatus(QuizAttemptStatus.COMPLETED);
            attempt.setScore(roundedTotal);
            attempt.setReviewedBy(reviewerId);
            attempt.setReviewedAt(now);
            attemptRepository.save(attempt);

            if (previousStatus == QuizAttemptStatus.PENDING_REVIEW && attempt.getStudentId() != null) {
                Test test = testRepository.findById(attempt.getQuizId()).orElse(null);
                studentRepository.findById(attempt.getStudentId()).ifPresent(student -> {
                    if (KtScoreCalculator.clearManualKtOverride(student, test, studentKtScoreRepository)) {
                        studentRepository.save(student);
                    }
                });
            }

            if (leaderboardService != null) {
                leaderboardService.broadcastUpdate();
            }
            if (auditService != null) {
                auditService.logEvent(
                        reviewerId,
                        formatUserName(reviewer) != null ? formatUserName(reviewer) : "STAFF",
                        reviewer != null && reviewer.getRole() != null ? reviewer.getRole().name() : "STAFF",
                        "QUIZ_MANUAL_REVIEW",
                        attemptId.toString(),
                        oldSummary,
                        "COMPLETED (score=" + roundedTotal + ")",
                        null
                );
            }
            publishQuizReviewedNotification(attempt, previousStatus, previousScore, previousComment, roundedTotal, maxScore);
        } else {
            attempt.setStatus(QuizAttemptStatus.PENDING_REVIEW);
            attempt.setScore(0.0);
            attemptRepository.save(attempt);
        }

        return getAttemptReview(attemptId);
    }

    @Transactional(readOnly = true)
    public StudentQuizReviewResponse getStudentReview(UUID quizId, UUID userId) {
        return getStudentReview(quizId, userId, null);
    }

    @Transactional(readOnly = true)
    public StudentQuizReviewResponse getStudentReview(UUID quizId, UUID userId, UUID attemptId) {
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));

        List<QuizAttempt> submitted = attemptRepository.findAllByQuizIdAndStudentId(quizId, student.getId()).stream()
                .filter(a -> a != null && (a.getStatus() == QuizAttemptStatus.COMPLETED || a.getStatus() == QuizAttemptStatus.PENDING_REVIEW))
                .toList();
        QuizAttempt attempt;
        if (attemptId != null) {
            attempt = submitted.stream()
                    .filter(a -> attemptId.equals(a.getId()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalStateException("Сданная попытка для этого теста не найдена"));
        } else {
            attempt = QuizAttemptSelector.latestSubmitted(submitted);
            if (attempt == null) {
                throw new IllegalStateException("Сданная попытка для этого теста не найдена");
            }
        }

        Test test = testRepository.findById(quizId).orElse(null);
        Instant now = Instant.now();
        boolean answersVisible = areAnswersVisible(test, now);
        Instant visibleUntil = (test != null && test.isShowAnswersAfterSubmit()) ? test.getAnswersVisibleUntil() : null;

        boolean pendingReview = attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW;
        List<QuizQuestion> questions = questionRepository.findAllByTestIdOrderByOrderingAsc(quizId);
        List<UUID> qIds = questions.stream().map(QuizQuestion::getId).filter(Objects::nonNull).toList();
        Map<UUID, List<QuizOption>> optionsByQuestion = answersVisible ? loadOptionsByQuestion(qIds) : Collections.emptyMap();

        Map<UUID, QuizAttemptAnswer> existingAnswers = answerRepository.findAllByAttemptId(attempt.getId()).stream()
                .filter(a -> a != null && a.getQuestionId() != null)
                .collect(Collectors.toMap(QuizAttemptAnswer::getQuestionId, a -> a, (a, b) -> b));

        double maxScore = 0.0;
        List<StudentQuizAnswerReviewItem> items = new ArrayList<>();
        int questionNumber = 0;

        for (QuizQuestion q : questions) {
            questionNumber++;
            double qPoints = q.getPoints() != null ? Math.max(0, q.getPoints()) : 0.0;
            maxScore += qPoints;

            if (!answersVisible) {
                if (!pendingReview) {
                    QuizAttemptAnswer ans = existingAnswers.get(q.getId());
                    String comment = ans != null ? ans.getManualComment() : null;
                    if (comment != null && !comment.isBlank()) {
                        items.add(new StudentQuizAnswerReviewItem(
                                q.getId(),
                                null,
                                null,
                                null,
                                0.0,
                                q.getOrdering() != null ? q.getOrdering() : 0,
                                Collections.emptyList(),
                                null,
                                null,
                                null,
                                null,
                                comment.trim(),
                                questionNumber
                        ));
                    }
                }
                continue;
            }

            List<QuizOption> qOptions = optionsByQuestion.getOrDefault(q.getId(), Collections.emptyList());
            QuizAttemptAnswer ans = existingAnswers.getOrDefault(
                    q.getId(),
                    synthesizeAnswerFromDraft(attempt, q, qOptions)
            );

            List<String> selectedTexts = resolveSelectedOptionTexts(qOptions, ans.getSelectedOptionIds());

            if (pendingReview) {
                items.add(new StudentQuizAnswerReviewItem(
                        q.getId(),
                        q.getType(),
                        q.getText(),
                        q.getDescription(),
                        qPoints,
                        q.getOrdering() != null ? q.getOrdering() : 0,
                        selectedTexts,
                        ans.getTextAnswer(),
                        null,
                        null,
                        null,
                        null,
                        questionNumber
                ));
            } else {
                double awarded = KtScoreCalculator.roundToTwoDecimals(ans.getAwardedPoints() != null ? ans.getAwardedPoints() : 0.0);
                Boolean effectiveCorrect = ans.getManualIsCorrect() != null ? ans.getManualIsCorrect() : ans.getAutoIsCorrect();
                String verdict = resolveStudentVerdict(effectiveCorrect, awarded, qPoints);
                items.add(new StudentQuizAnswerReviewItem(
                        q.getId(),
                        q.getType(),
                        q.getText(),
                        q.getDescription(),
                        qPoints,
                        q.getOrdering() != null ? q.getOrdering() : 0,
                        selectedTexts,
                        ans.getTextAnswer(),
                        effectiveCorrect,
                        verdict,
                        awarded,
                        ans.getManualComment(),
                        questionNumber
                ));
            }
        }

        int attemptNum = attempt.getAttemptNumber() != null && attempt.getAttemptNumber() >= 1
                ? attempt.getAttemptNumber()
                : 1;

        return new StudentQuizReviewResponse(
                attempt.getId(),
                attempt.getQuizId(),
                attempt.getStatus(),
                attempt.getCompletedAt(),
                attempt.isAutoClosedByTimeout(),
                pendingReview ? null : KtScoreCalculator.roundToTwoDecimals(attempt.getScore() != null ? attempt.getScore() : 0.0),
                pendingReview ? null : KtScoreCalculator.roundToTwoDecimals(maxScore),
                pendingReview ? null : attempt.getReviewedAt(),
                pendingReview ? null : attempt.getReviewComment(),
                items,
                attemptNum,
                answersVisible,
                visibleUntil
        );
    }

    @Transactional(readOnly = true)
    public List<TestStudentAttemptGrantResponse> listAttemptGrants(UUID testId) {
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        if (attemptGrantRepository == null) {
            return Collections.emptyList();
        }
        List<TestStudentAttemptGrant> grants = attemptGrantRepository.findAllByTestId(testId).stream()
                .filter(g -> g != null && g.getExtraAttempts() > 0)
                .toList();
        if (grants.isEmpty()) {
            return Collections.emptyList();
        }

        Set<UUID> studentIds = grants.stream().map(TestStudentAttemptGrant::getStudentId).collect(Collectors.toSet());
        Map<UUID, Student> studentsById = studentRepository.findAllById(studentIds).stream()
                .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));
        Map<UUID, Long> usedByStudent = attemptRepository.findAllByQuizIdAndStatusIn(
                        testId,
                        List.of(QuizAttemptStatus.COMPLETED, QuizAttemptStatus.PENDING_REVIEW)
                ).stream()
                .filter(a -> a != null && a.getStudentId() != null && studentIds.contains(a.getStudentId()))
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId, Collectors.counting()));
        int baseMax = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;

        List<TestStudentAttemptGrantResponse> result = new ArrayList<>();
        for (TestStudentAttemptGrant grant : grants) {
            Student s = studentsById.get(grant.getStudentId());
            AcademicGroup group = s != null ? s.getAcademicGroup() : null;
            int used = usedByStudent.getOrDefault(grant.getStudentId(), 0L).intValue();
            int extra = Math.max(0, grant.getExtraAttempts());
            result.add(new TestStudentAttemptGrantResponse(
                    grant.getStudentId(),
                    s != null ? s.getFullName() : "Студент",
                    s != null && s.getStudentCode() != null ? s.getStudentCode() : "",
                    group != null && group.getName() != null ? group.getName() : "",
                    extra,
                    used,
                    baseMax + extra,
                    grant.getUpdatedAt()
            ));
        }
        result.sort(Comparator.comparing(TestStudentAttemptGrantResponse::studentName, String.CASE_INSENSITIVE_ORDER));
        return result;
    }

    @Transactional
    public TestStudentAttemptGrantResponse grantExtraAttempt(
            UUID testId,
            UUID studentId,
            GrantAttemptRequest request,
            User admin
    ) {
        if (attemptGrantRepository == null) {
            throw new IllegalStateException("Хранилище дополнительных попыток недоступно");
        }
        Test test = testRepository.findById(testId)
                .orElseThrow(() -> new IllegalArgumentException("Тест не найден"));
        Student student = studentRepository.findById(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Студент не найден"));

        TestStudentAttemptGrant grant = attemptGrantRepository.findByTestIdAndStudentId(testId, studentId)
                .orElseGet(() -> TestStudentAttemptGrant.builder()
                        .testId(testId)
                        .studentId(studentId)
                        .extraAttempts(0)
                        .build());

        int oldExtra = Math.max(0, grant.getExtraAttempts());
        int newExtra;
        if (request != null && request.extraAttempts() != null) {
            if (request.extraAttempts() < 0 || request.extraAttempts() > 100) {
                throw new IllegalArgumentException("extraAttempts must be between 0 and 100");
            }
            newExtra = request.extraAttempts();
        } else {
            int delta = (request != null && request.delta() != null) ? request.delta() : 1;
            newExtra = Math.max(0, Math.min(100, oldExtra + delta));
        }

        grant.setExtraAttempts(newExtra);
        grant.setGrantedBy(admin != null ? admin.getId() : null);
        TestStudentAttemptGrant saved = attemptGrantRepository.save(grant);

        int used = (int) attemptRepository.findAllByQuizIdAndStudentId(testId, studentId).stream()
                .filter(a -> a != null && (a.getStatus() == QuizAttemptStatus.COMPLETED
                        || a.getStatus() == QuizAttemptStatus.PENDING_REVIEW))
                .count();
        int baseMax = (test.getMaxAttempts() != null && test.getMaxAttempts() >= 1) ? test.getMaxAttempts() : 1;

        if (auditService != null) {
            auditService.logEvent(
                    admin != null ? admin.getId() : null,
                    admin != null ? admin.getUsername() : "SYSTEM",
                    admin != null && admin.getRole() != null ? admin.getRole().name() : "ADMIN",
                    "TEST_ATTEMPT_GRANT",
                    testId + ":" + studentId,
                    "extraAttempts=" + oldExtra,
                    "extraAttempts=" + newExtra,
                    null
            );
        }

        if (newExtra > oldExtra && eventPublisher != null && student.getUserId() != null) {
            try {
                String testTitle = test.getTitle() != null && !test.getTitle().isBlank() ? test.getTitle() : "Тест";
                eventPublisher.publishEvent(NotificationEvent.forUser(
                        student.getUserId(),
                        NotificationType.TEST_ATTEMPT_GRANTED,
                        "Открыта доп. попытка: " + testTitle,
                        "Доступно попыток: " + (baseMax + newExtra) + " (использовано " + used + ")",
                        "/participant/test/" + testId
                ));
            } catch (RuntimeException ignored) {
                // Notification failures must not disrupt attempt grants
            }
        }

        AcademicGroup group = student.getAcademicGroup();
        return new TestStudentAttemptGrantResponse(
                student.getId(),
                student.getFullName(),
                student.getStudentCode() != null ? student.getStudentCode() : "",
                group != null && group.getName() != null ? group.getName() : "",
                newExtra,
                used,
                baseMax + newExtra,
                saved.getUpdatedAt()
        );
    }

    private QuizAttemptAnswer synthesizeAnswerFromDraft(
            QuizAttempt attempt,
            QuizQuestion question,
            List<QuizOption> options
    ) {
        List<String> rawDraft = attempt.getDraftAnswers() != null
                ? attempt.getDraftAnswers().get(question.getId().toString())
                : null;
        List<String> normalized = QuizGradingSupport.normalizeAnswerForQuestion(question, rawDraft, false);
        QuizGradingSupport.AutoGradeResult grade = QuizGradingSupport.gradeQuestion(question, options, normalized, false);

        if (QuizGradingSupport.isTextQuestion(question)) {
            return QuizAttemptAnswer.builder()
                    .attemptId(attempt.getId())
                    .questionId(question.getId())
                    .selectedOptionIds(new ArrayList<>())
                    .textAnswer(normalized.isEmpty() ? null : normalized.get(0))
                    .autoIsCorrect(null)
                    .autoPoints(0.0)
                    .awardedPoints(0.0)
                    .manuallyGraded(false)
                    .build();
        }
        return QuizAttemptAnswer.builder()
                .attemptId(attempt.getId())
                .questionId(question.getId())
                .selectedOptionIds(new ArrayList<>(normalized))
                .textAnswer(null)
                .autoIsCorrect(grade.isCorrect())
                .autoPoints(grade.points())
                .awardedPoints(grade.points())
                .manuallyGraded(false)
                .build();
    }

    private Map<UUID, List<QuizOption>> loadOptionsByQuestion(List<UUID> qIds) {
        if (qIds == null || qIds.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, List<QuizOption>> map = new HashMap<>();
        for (QuizOption opt : optionRepository.findAllByQuestionIdIn(qIds)) {
            if (opt != null && opt.getQuestionId() != null) {
                map.computeIfAbsent(opt.getQuestionId(), k -> new ArrayList<>()).add(opt);
            }
        }
        map.values().forEach(list -> list.sort(QuizService.CANONICAL_OPTION_COMPARATOR));
        return map;
    }

    private Map<UUID, User> loadUsersById(Set<UUID> userIds) {
        if (userRepository == null || userIds == null || userIds.isEmpty()) {
            return Collections.emptyMap();
        }
        return userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, u -> u, (a, b) -> a));
    }

    private static List<String> resolveSelectedOptionTexts(List<QuizOption> options, List<String> selectedIds) {
        if (selectedIds == null || selectedIds.isEmpty() || options == null || options.isEmpty()) {
            return Collections.emptyList();
        }
        Map<String, String> textByIdLower = new HashMap<>();
        for (QuizOption opt : options) {
            if (opt != null && opt.getId() != null) {
                textByIdLower.put(opt.getId().toString().toLowerCase(Locale.ROOT), opt.getOptionText());
            }
        }
        List<String> texts = new ArrayList<>();
        for (String id : selectedIds) {
            if (id != null) {
                String text = textByIdLower.get(id.trim().toLowerCase(Locale.ROOT));
                if (text != null) {
                    texts.add(text);
                }
            }
        }
        return texts;
    }

    private static String resolveStudentVerdict(Boolean isCorrect, double awardedPoints, double maxPoints) {
        if (awardedPoints <= 0.0) {
            return "INCORRECT";
        }
        if (awardedPoints >= maxPoints && !Boolean.FALSE.equals(isCorrect)) {
            return "CORRECT";
        }
        if (awardedPoints < maxPoints) {
            return "PARTIAL";
        }
        return Boolean.FALSE.equals(isCorrect) ? "INCORRECT" : "CORRECT";
    }

    private static List<QuizAttemptStatus> resolveTargetStatuses(String statusFilter) {
        if (statusFilter == null || statusFilter.isBlank() || "ALL".equalsIgnoreCase(statusFilter)) {
            return List.of(QuizAttemptStatus.PENDING_REVIEW, QuizAttemptStatus.COMPLETED);
        }
        String normalized = statusFilter.trim().toUpperCase(Locale.ROOT);
        if ("PENDING_REVIEW".equals(normalized)) {
            return List.of(QuizAttemptStatus.PENDING_REVIEW);
        }
        if ("COMPLETED".equals(normalized)) {
            return List.of(QuizAttemptStatus.COMPLETED);
        }
        throw new IllegalArgumentException("Недопустимый фильтр статуса: " + statusFilter);
    }

    private static boolean hasManualKtOverride(Test test, Student student) {
        if (test == null || student == null || !test.isControlPoint()) {
            return false;
        }
        Integer ktNum = test.getEffectiveKtNumber();
        if (ktNum == null) {
            return false;
        }
        return switch (ktNum) {
            case 1 -> student.isKt1ManualOverride();
            case 2 -> student.isKt2ManualOverride();
            case 3 -> student.isKt3ManualOverride();
            case 4 -> student.isKt4ManualOverride();
            default -> false;
        };
    }

    private static int compareInstants(Instant a, Instant b, boolean ascending) {
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        return ascending ? a.compareTo(b) : b.compareTo(a);
    }

    private static String formatUserName(User user) {
        if (user == null) {
            return null;
        }
        if (user.getUsername() != null && !user.getUsername().isBlank()) {
            return user.getUsername();
        }
        return user.getEmail();
    }

    private static String trimOrNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private void publishQuizReviewedNotification(
            QuizAttempt attempt,
            QuizAttemptStatus previousStatus,
            Double previousScore,
            String previousComment,
            double roundedTotal,
            double maxScore
    ) {
        if (eventPublisher == null || attempt == null || attempt.getStudentId() == null) {
            return;
        }
        try {
            boolean isReReview = previousStatus == QuizAttemptStatus.COMPLETED;
            double oldVal = KtScoreCalculator.roundToTwoDecimals(previousScore != null ? previousScore : 0.0);
            if (isReReview
                    && Math.abs(oldVal - roundedTotal) < 0.005
                    && Objects.equals(previousComment, attempt.getReviewComment())) {
                return;
            }
            Student student = studentRepository.findById(attempt.getStudentId()).orElse(null);
            if (student == null || student.getUserId() == null) {
                return;
            }
            String testTitle = testRepository.findById(attempt.getQuizId())
                    .map(Test::getTitle)
                    .filter(t -> !t.isBlank())
                    .orElse(null);
            String title = isReReview
                    ? (testTitle != null ? "Баллы за тест обновлены: " + testTitle : "Баллы за тест обновлены")
                    : (testTitle != null ? "Тест проверен: " + testTitle : "Тест проверен");
            String maxSuffix = maxScore > 0 ? " из " + formatScore(maxScore) : "";
            String body = isReReview
                    ? "Балл: " + formatScore(oldVal) + " → " + formatScore(roundedTotal) + maxSuffix
                    : "Итоговый балл: " + formatScore(roundedTotal) + maxSuffix;
            if (attempt.getReviewComment() != null && !attempt.getReviewComment().isBlank()) {
                body = body + ". Комментарий: " + attempt.getReviewComment().trim();
            }
            String link = attempt.getQuizId() != null ? "/participant/test/" + attempt.getQuizId() : "/participant/test";
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    student.getUserId(),
                    NotificationType.QUIZ_REVIEWED,
                    title,
                    body,
                    link
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt quiz review
        }
    }

    private static String formatScore(double value) {
        double rounded = KtScoreCalculator.roundToTwoDecimals(value);
        if (Math.abs(rounded - Math.rint(rounded)) < 1e-9) {
            return String.format(Locale.US, "%.0f", rounded);
        }
        String formatted = String.format(Locale.US, "%.2f", rounded);
        return formatted.endsWith("0") ? formatted.substring(0, formatted.length() - 1) : formatted;
    }
}
