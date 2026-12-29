package com.arcx.ctfplatform.attempts.service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.dto.ChallengeSubmitResponse;
import com.arcx.ctfplatform.attempts.dto.FlagRateLimitStatusDto;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.exception.FlagRateLimitException;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.entity.TaskType;
import com.arcx.ctfplatform.challenges.hints.TaskHintService;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.security.FlagHashService;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService.CompetitionAccessStatus;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.QuizService;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttemptService {

    public static final int DEFAULT_MAX_WRONG_ATTEMPTS_PER_MINUTE = 5;
    public static final int DEFAULT_MAX_WRONG_ATTEMPTS_PER_HOUR = 25;

    private final int maxWrongFlagAttemptsPerMinute;
    private final int maxWrongFlagAttemptsPerHour;

    private final StudentRepository studentRepository;
    private final CtfTaskRepository ctfTaskRepository;
    private final AttemptRepository attemptRepository;
    private final CompetitionRepository competitionRepository;
    private final UserRepository userRepository;
    private final LeaderboardService leaderboardService;
    private final TestRepository testRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    @Autowired(required = false)
    private FlagHashService flagHashService;

    @Autowired(required = false)
    private CompetitionAccessService competitionAccessService;

    @Autowired(required = false)
    private TaskHintService taskHintService;

    public void setFlagHashService(FlagHashService flagHashService) {
        this.flagHashService = flagHashService;
    }

    public void setCompetitionAccessService(CompetitionAccessService competitionAccessService) {
        this.competitionAccessService = competitionAccessService;
    }

    public void setTaskHintService(TaskHintService taskHintService) {
        this.taskHintService = taskHintService;
    }

    public AttemptService(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            UserRepository userRepository,
            LeaderboardService leaderboardService
    ) {
        this(studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                userRepository, leaderboardService, null, null);
    }

    public AttemptService(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            UserRepository userRepository,
            LeaderboardService leaderboardService,
            TestRepository testRepository
    ) {
        this(studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                userRepository, leaderboardService, testRepository, null);
    }

    public AttemptService(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            UserRepository userRepository,
            LeaderboardService leaderboardService,
            TestRepository testRepository,
            QuizAttemptRepository quizAttemptRepository
    ) {
        this(
                studentRepository,
                ctfTaskRepository,
                attemptRepository,
                competitionRepository,
                userRepository,
                leaderboardService,
                testRepository,
                quizAttemptRepository,
                DEFAULT_MAX_WRONG_ATTEMPTS_PER_MINUTE,
                DEFAULT_MAX_WRONG_ATTEMPTS_PER_HOUR
        );
    }

    @Autowired
    public AttemptService(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            UserRepository userRepository,
            LeaderboardService leaderboardService,
            @Autowired(required = false) TestRepository testRepository,
            @Autowired(required = false) QuizAttemptRepository quizAttemptRepository,
            @Value("${app.security.flag-submit.max-wrong-per-minute:5}") int maxWrongFlagAttemptsPerMinute,
            @Value("${app.security.flag-submit.max-wrong-per-hour:25}") int maxWrongFlagAttemptsPerHour
    ) {
        this.maxWrongFlagAttemptsPerMinute = Math.max(1, maxWrongFlagAttemptsPerMinute);
        this.maxWrongFlagAttemptsPerHour = Math.max(this.maxWrongFlagAttemptsPerMinute, maxWrongFlagAttemptsPerHour);
        this.studentRepository = studentRepository;
        this.ctfTaskRepository = ctfTaskRepository;
        this.attemptRepository = attemptRepository;
        this.competitionRepository = competitionRepository;
        this.userRepository = userRepository;
        this.leaderboardService = leaderboardService;
        this.testRepository = testRepository;
        this.quizAttemptRepository = quizAttemptRepository;
    }

    @Transactional
    public ChallengeSubmitResponse submitFlag(UUID userId, UUID taskId, String submittedFlag) {
        return submitFlag(userId, taskId, submittedFlag, null);
    }

    @Transactional
    public ChallengeSubmitResponse submitFlag(UUID userId, UUID taskId, String submittedFlag, UUID requestedCompetitionId) {
        Student student = getStudentOrThrow(userId);
        validateStudentCanSubmit(student);

        CtfTask task = getTaskOrThrow(taskId);
        validateTaskAccessibleForSubmission(task);

        if (task.getTaskType() != TaskType.FLAG) {
            throw new IllegalArgumentException("Invalid task type for this endpoint");
        }

        Competition resolvedComp = resolveCompetitionForTaskSubmission(task, student, requestedCompetitionId);
        UUID competitionId = resolvedComp != null ? resolvedComp.getId() : null;
        boolean isTestCompetition = resolvedComp != null && resolvedComp.isTestMode();
        checkIfAlreadySolved(taskId, student.getId(), competitionId);

        long solves = competitionId != null
                ? attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(task.getId(), competitionId, true)
                : attemptRepository.countByTaskIdAndCompetitionIdIsNullAndIsCorrect(task.getId(), true);
        boolean anyCorrectAlready = solves > 0 || (competitionId != null
                ? attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(task.getId(), competitionId)
                : attemptRepository.existsByTaskIdAndCompetitionIdIsNullAndIsCorrectTrue(task.getId()));
        if (task.isFirstBloodOnly() && anyCorrectAlready) {
            throw new IllegalArgumentException("First Blood Only challenge has already been solved");
        }

        Instant now = Instant.now();
        List<Attempt> wrongLastHour = loadRecentWrongAttempts(task.getId(), student.getId(), now);
        FlagRateLimitStatusDto preSubmitStatus = computeRateLimitStatus(wrongLastHour, now);
        ensureFlagSubmitRateLimit(preSubmitStatus, wrongLastHour, now);

        boolean isCorrect = matchesStoredFlag(task, submittedFlag);
        boolean isFirstBlood = isCorrect && !anyCorrectAlready;
        
        int firstBloodReward = (task.getMaxScore() != null && task.getMaxScore() > 0) ? task.getMaxScore() : task.getBaseScore();
        Integer score = isCorrect ? (task.isFirstBloodOnly() ? (isFirstBlood ? firstBloodReward : 0) : task.getBaseScore()) : 0;
        if (isCorrect && score > 0 && taskHintService != null) {
            int hintPenalty = taskHintService.getUnlockedPenaltySum(student.getId(), task.getId());
            score = Math.max(0, score - hintPenalty);
        }

        Attempt attempt = Attempt.builder()
                .taskId(task.getId())
                .competitionId(competitionId)
                .studentId(student.getId())
                .submittedFlag(submittedFlag != null ? submittedFlag : "")
                .isCorrect(isCorrect)
                .scoreAwarded(score)
                .build();

        attemptRepository.save(attempt);

        FlagRateLimitStatusDto postSubmitStatus = preSubmitStatus;
        if (!isCorrect) {
            Instant recordedAt = attempt.getSubmittedAt() != null ? attempt.getSubmittedAt() : now;
            List<Attempt> updatedWrong = new ArrayList<>(wrongLastHour);
            updatedWrong.add(Attempt.builder()
                    .taskId(task.getId())
                    .studentId(student.getId())
                    .isCorrect(false)
                    .submittedAt(recordedAt)
                    .build());
            postSubmitStatus = computeRateLimitStatus(updatedWrong, recordedAt);
        }

        if (isCorrect) {
            leaderboardService.broadcastUpdate();
            if (isFirstBlood && !isTestCompetition && !shouldSuppressFirstBloodBroadcast(task, student.getId(), resolvedComp)) {
                String username = student.getUserId() != null
                        ? userRepository.findById(student.getUserId())
                                .map(User::getUsername)
                                .filter(u -> u != null && !u.isBlank())
                                .orElse("Student")
                        : "Student";
                if (competitionId != null) {
                    leaderboardService.broadcastFirstBlood(task.getId(), competitionId, username, task.getTitle());
                } else {
                    leaderboardService.broadcastFirstBlood(task.getId(), username, task.getTitle());
                }
            }
        }

        int awardedPoints = score != null ? score : 0;
        String message;
        if (isCorrect && isTestCompetition) {
            message = "Флаг принят! Тестовое CTF: +" + awardedPoints + " усл. баллов (не идёт в рейтинг)";
        } else if (isCorrect) {
            message = "Флаг принят! Начислено баллов: " + awardedPoints;
        } else {
            message = "Неверный флаг. Попробуйте ещё раз.";
        }
        return new ChallengeSubmitResponse(task.getId(), isCorrect, message, awardedPoints, postSubmitStatus);
    }

    @Transactional(readOnly = true)
    public FlagRateLimitStatusDto getFlagRateLimitStatus(UUID userId, UUID taskId) {
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (!ctfTaskRepository.existsById(taskId)) {
            throw new IllegalArgumentException("Task not found");
        }
        Instant now = Instant.now();
        List<Attempt> wrongLastHour = loadRecentWrongAttempts(taskId, student.getId(), now);
        return computeRateLimitStatus(wrongLastHour, now);
    }

    private void validateStudentCanSubmit(Student student) {
        if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION
                || student.getStatus() == StudentStatus.BLOCKED
                || student.getStatus() == StudentStatus.DISQUALIFIED) {
            throw new IllegalStateException("Student status does not allow submissions: " + student.getStatus());
        }
    }

    private void validateTaskAccessibleForSubmission(CtfTask task) {
        if ("RESERVE".equalsIgnoreCase(task.getPool())) {
            throw new IllegalArgumentException("Task is not available");
        }
    }

    private boolean shouldSuppressFirstBloodBroadcast(CtfTask task, UUID studentId, Competition resolvedComp) {
        if (resolvedComp != null) {
            return resolvedComp.isLeaderboardHidden()
                    || (resolvedComp.getHiddenStudentIds() != null && resolvedComp.getHiddenStudentIds().contains(studentId));
        }
        List<Competition> allComps = competitionRepository.findAll();
        List<Competition> relevant = allComps.stream()
                .filter(c -> c.getStatus() == CompetitionStatus.ACTIVE || (c.getTasks() != null && c.getTasks().contains(task)))
                .toList();
        if (relevant.isEmpty()) {
            relevant = allComps;
        }
        return relevant.stream().anyMatch(c ->
                c.isLeaderboardHidden()
                || (c.getHiddenStudentIds() != null && c.getHiddenStudentIds().contains(studentId)));
    }

    private Student getStudentOrThrow(UUID userId) {
        return studentRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
    }

    private CtfTask getTaskOrThrow(UUID taskId) {
        return ctfTaskRepository.findByIdWithLock(taskId)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));
    }

    private Competition resolveCompetitionForTaskSubmission(CtfTask task, Student student, UUID requestedCompetitionId) {
        UUID studentId = student.getId();
        AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, null);
        Instant now = Instant.now();
        List<Competition> allComps = competitionRepository.findAll();

        if (requestedCompetitionId != null) {
            Competition requested = allComps.stream()
                    .filter(c -> c != null && requestedCompetitionId.equals(c.getId()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Competition not found"));
            boolean containsTask = requested.getTasks() != null && requested.getTasks().stream()
                    .anyMatch(t -> t != null && (t.equals(task) || (task.getId() != null && task.getId().equals(t.getId()))));
            if (!containsTask) {
                throw new IllegalArgumentException("Task is not associated with this competition");
            }
            if (!AudienceScope.isCompetitionVisibleToStudent(requested, studentAudience)) {
                throw new IllegalArgumentException("Task is not available");
            }
            boolean isActive = requested.getStatus() == CompetitionStatus.ACTIVE
                    && (requested.getStartDate() == null || !now.isBefore(requested.getStartDate()))
                    && (requested.getEndDate() == null || !now.isAfter(requested.getEndDate()));
            if (!isActive) {
                throw new IllegalArgumentException("Competition is not active");
            }
            Map<UUID, CompetitionAccessStatus> accessMap =
                    evaluateCompetitionAccess(List.of(requested), student, studentAudience);
            if (!accessMap.getOrDefault(requested.getId(), CompetitionAccessStatus.UNLOCKED).unlocked()) {
                throw new AccessDeniedException(CompetitionAccessService.ACCESS_DENIED_MESSAGE);
            }
            return requested;
        }

        List<Competition> allCompsWithTask = allComps.stream()
                .filter(c -> c.getTasks() != null && c.getTasks().contains(task))
                .toList();
        List<Competition> competitions = allCompsWithTask.stream()
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, studentAudience))
                .toList();

        List<Competition> activeMatchingComps = competitions.stream()
                .filter(c -> c.getStatus() == CompetitionStatus.ACTIVE)
                .toList();
        Map<UUID, CompetitionAccessStatus> accessByCompId =
                evaluateCompetitionAccess(activeMatchingComps, student, studentAudience);
        List<Competition> unlockedActiveComps = new ArrayList<>();
        List<Competition> lockedActiveComps = new ArrayList<>();
        for (Competition comp : activeMatchingComps) {
            if (accessByCompId.getOrDefault(comp.getId(), CompetitionAccessStatus.UNLOCKED).unlocked()) {
                unlockedActiveComps.add(comp);
            } else {
                lockedActiveComps.add(comp);
            }
        }
        Competition activeComp = StudentScoreCalculator.selectActiveRatedCompetition(unlockedActiveComps, now);
        if (activeComp == null) {
            activeComp = StudentScoreCalculator.selectActiveCompetition(unlockedActiveComps, now);
        }
        if (activeComp != null) {
            return activeComp;
        }

        boolean hasActive = false;
        List<Test> matchingPublishedTests = List.of();
        boolean hasExpiredQuizAttempt = false;
        if (testRepository != null) {
            List<Test> publishedTests = testRepository.findAllByStatus(TestStatus.PUBLISHED);
            matchingPublishedTests = publishedTests.stream()
                    .filter(t -> t.getTasks() != null && t.getTasks().contains(task))
                    .filter(t -> AudienceScope.isTestVisibleToStudent(t, studentAudience))
                    .toList();
            if (!matchingPublishedTests.isEmpty() && quizAttemptRepository != null) {
                for (Test test : matchingPublishedTests) {
                    List<QuizAttempt> attempts = quizAttemptRepository.findAllByQuizIdAndStudentId(test.getId(), studentId);
                    if (attempts == null) {
                        continue;
                    }
                    for (QuizAttempt attempt : attempts) {
                        if (attempt != null && attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
                            if (isQuizAttemptExpired(test, attempt, now)) {
                                hasExpiredQuizAttempt = true;
                            } else {
                                hasActive = true;
                                break;
                            }
                        }
                    }
                    if (hasActive) {
                        break;
                    }
                }
            }
        }

        if (!hasActive) {
            if (!matchingPublishedTests.isEmpty()) {
                if (hasExpiredQuizAttempt) {
                    throw new IllegalStateException("Quiz time limit exceeded");
                }
                throw new IllegalStateException("No active attempt found for this quiz");
            }
            if (allCompsWithTask.isEmpty()) {
                throw new IllegalArgumentException("Task is not associated with any competition");
            }
            if (competitions.isEmpty()) {
                throw new IllegalArgumentException("Task is not available");
            }
            if (StudentScoreCalculator.selectActiveCompetition(lockedActiveComps, now) != null) {
                throw new AccessDeniedException(CompetitionAccessService.ACCESS_DENIED_MESSAGE);
            }
            throw new IllegalArgumentException("Competition is not active");
        }
        return null;
    }

    private Map<UUID, CompetitionAccessStatus> evaluateCompetitionAccess(
            Collection<Competition> competitions,
            Student student,
            AudienceScope.StudentAudience audience
    ) {
        if (competitionAccessService != null) {
            return competitionAccessService.evaluateAll(competitions, student, audience);
        }
        return CompetitionAccessService.evaluateAll(
                competitions, student, audience, testRepository, quizAttemptRepository);
    }

    private boolean isQuizAttemptExpired(Test test, QuizAttempt attempt, Instant now) {
        return QuizService.isAttemptExpired(test, attempt, now, QuizService.SUBMIT_GRACE_SECONDS);
    }

    private void checkIfAlreadySolved(UUID taskId, UUID studentId, UUID competitionId) {
        boolean alreadySolved = competitionId != null
                ? attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, competitionId, true)
                : attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdIsNullAndIsCorrect(taskId, studentId, true);
        if (alreadySolved) {
            throw new IllegalArgumentException("Challenge already solved");
        }
    }

    private List<Attempt> loadRecentWrongAttempts(UUID taskId, UUID studentId, Instant now) {
        Instant hourStart = now.minusSeconds(3600);
        List<Attempt> rows = attemptRepository
                .findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(
                        taskId, studentId, hourStart);
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        return rows.stream()
                .filter(Objects::nonNull)
                .filter(a -> a.getSubmittedAt() != null && a.getSubmittedAt().isAfter(hourStart))
                .sorted(Comparator.comparing(Attempt::getSubmittedAt))
                .toList();
    }

    private FlagRateLimitStatusDto computeRateLimitStatus(List<Attempt> wrongLastHour, Instant now) {
        Instant minuteStart = now.minusSeconds(60);
        List<Instant> hourTimestamps = wrongLastHour.stream()
                .map(Attempt::getSubmittedAt)
                .filter(Objects::nonNull)
                .sorted()
                .toList();
        List<Instant> minuteTimestamps = hourTimestamps.stream()
                .filter(ts -> ts.isAfter(minuteStart))
                .toList();

        int wrongMinuteCount = minuteTimestamps.size();
        int wrongHourCount = hourTimestamps.size();

        int remainingMinute = Math.max(0, maxWrongFlagAttemptsPerMinute - wrongMinuteCount);
        int remainingHour = Math.max(0, maxWrongFlagAttemptsPerHour - wrongHourCount);

        long retryMinute = computeRetryAfterSeconds(minuteTimestamps, maxWrongFlagAttemptsPerMinute, 60L, now);
        long retryHour = computeRetryAfterSeconds(hourTimestamps, maxWrongFlagAttemptsPerHour, 3600L, now);
        long retryAfter = Math.max(retryMinute, retryHour);

        return new FlagRateLimitStatusDto(
                remainingMinute,
                maxWrongFlagAttemptsPerMinute,
                remainingHour,
                maxWrongFlagAttemptsPerHour,
                retryAfter
        );
    }

    private long computeRetryAfterSeconds(List<Instant> sortedAsc, int maxAttempts, long windowSeconds, Instant now) {
        if (sortedAsc.size() < maxAttempts) {
            return 0L;
        }
        int blockingIndex = sortedAsc.size() - maxAttempts;
        Instant expiresAt = sortedAsc.get(blockingIndex).plusSeconds(windowSeconds);
        long millisLeft = Duration.between(now, expiresAt).toMillis();
        if (millisLeft <= 0) {
            return 1L;
        }
        return (millisLeft + 999L) / 1000L;
    }

    private void ensureFlagSubmitRateLimit(FlagRateLimitStatusDto status, List<Attempt> wrongLastHour, Instant now) {
        if (status.remainingAttemptsMinute() <= 0) {
            Instant minuteStart = now.minusSeconds(60);
            List<Instant> minuteTimestamps = wrongLastHour.stream()
                    .map(Attempt::getSubmittedAt)
                    .filter(ts -> ts != null && ts.isAfter(minuteStart))
                    .sorted()
                    .toList();
            List<Instant> hourTimestamps = wrongLastHour.stream()
                    .map(Attempt::getSubmittedAt)
                    .filter(Objects::nonNull)
                    .sorted()
                    .toList();
            long retryMinute = computeRetryAfterSeconds(minuteTimestamps, maxWrongFlagAttemptsPerMinute, 60L, now);
            long retryHour = computeRetryAfterSeconds(hourTimestamps, maxWrongFlagAttemptsPerHour, 3600L, now);
            if (retryHour > retryMinute && status.remainingAttemptsHour() <= 0) {
                throw new FlagRateLimitException(
                        "Hourly wrong flag attempt limit reached. Please try again later.",
                        status);
            }
            throw new FlagRateLimitException(
                    "Too many wrong attempts. Please wait before trying again.",
                    status);
        }
        if (status.remainingAttemptsHour() <= 0) {
            throw new FlagRateLimitException(
                    "Hourly wrong flag attempt limit reached. Please try again later.",
                    status);
        }
    }

    private boolean matchesStoredFlag(CtfTask task, String submittedFlag) {
        String stored = task.getFlag();
        if (stored == null || submittedFlag == null) {
            return false;
        }
        if (flagHashService == null) {
            return stored.equals(submittedFlag);
        }
        boolean matched = flagHashService.matches(submittedFlag, stored);
        if (matched && !flagHashService.isHashed(stored)) {
            task.setFlag(flagHashService.hash(submittedFlag));
            ctfTaskRepository.save(task);
        }
        return matched;
    }
}
