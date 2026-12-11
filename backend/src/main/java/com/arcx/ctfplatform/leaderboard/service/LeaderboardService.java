package com.arcx.ctfplatform.leaderboard.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.CourseSettingsService;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

@Slf4j
@Service
public class LeaderboardService {

    static final int MAX_SUBSCRIPTIONS_PER_USER = 3;
    static final int MAX_SUBSCRIPTIONS_GLOBAL = 300;
    static final long SSE_TIMEOUT_MS = 30 * 60 * 1000L;
    static final long PROJECTION_CACHE_TTL_NANOS = 3_000_000_000L;
    static final long SEND_TIMEOUT_MS = 5_000L;
    static final long HEARTBEAT_INTERVAL_SECONDS = 25L;

    private final StudentRepository studentRepository;
    private final UserRepository userRepository;
    private final LabScoreService labScoreService;
    private final GradingService gradingService;
    private final AttemptRepository attemptRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;
    private final PromoCodeRepository promoCodeRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final CompetitionRepository competitionRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final TransactionTemplate transactionTemplate;

    @Autowired(required = false)
    private QuizQuestionRepository quizQuestionRepository;

    @Autowired(required = false)
    private CourseSettingsService courseSettingsService;

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setCourseSettingsService(CourseSettingsService courseSettingsService) {
        this.courseSettingsService = courseSettingsService;
    }

    private record Subscriber(
            SseEmitter emitter,
            String scopeType,
            UUID scopeId,
            UUID userId,
            boolean isAdmin,
            UUID studentId,
            String username,
            Instant tokenExpiresAt,
            boolean eventsOnly,
            AtomicBoolean sending
    ) {
    }

    private record ComputedRow(
            UUID studentId,
            UUID userId,
            UUID groupId,
            UUID streamId,
            StudentStatus status,
            boolean individuallyHidden,
            String studentUsername,
            LeaderboardEntry adminEntry,
            LeaderboardEntry ownStudentEntry,
            LeaderboardEntry publicMaskedEntry
    ) {
    }

    private record ProjectionContext(
            boolean leaderboardHiddenGlobally,
            List<ComputedRow> rows,
            Map<UUID, User> usersById,
            Map<UUID, Student> studentsByUserId
    ) {
    }

    private record CachedProjection(
            ProjectionContext context,
            long createdAtNanos
    ) {
    }

    private record OutboundMessage(
            Subscriber subscriber,
            SseEmitter.SseEventBuilder event
    ) {
    }

    private final List<Subscriber> subscribers = new CopyOnWriteArrayList<>();
    private final ExecutorService sseExecutor = Executors.newFixedThreadPool(2, runnable -> {
        Thread thread = new Thread(runnable, "leaderboard-sse");
        thread.setDaemon(true);
        return thread;
    });
    private final ExecutorService sseSendExecutor = Executors.newVirtualThreadPerTaskExecutor();
    private final ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "leaderboard-sse-heartbeat");
        thread.setDaemon(true);
        return thread;
    });
    private final AtomicBoolean broadcastRunning = new AtomicBoolean(false);
    private final AtomicBoolean broadcastPending = new AtomicBoolean(false);
    private final Object projectionCacheLock = new Object();
    private volatile CachedProjection cachedProjection;

    @PreDestroy
    public void shutdownSseExecutor() {
        heartbeatScheduler.shutdownNow();
        sseExecutor.shutdownNow();
        sseSendExecutor.shutdownNow();
    }

    public LeaderboardService(
            StudentRepository studentRepository,
            UserRepository userRepository,
            LabScoreService labScoreService,
            GradingService gradingService,
            AttemptRepository attemptRepository,
            QuizAttemptRepository quizAttemptRepository,
            TestRepository testRepository,
            PromoCodeRepository promoCodeRepository,
            PromoCodeClaimRepository promoCodeClaimRepository,
            ScoreAdjustmentRepository scoreAdjustmentRepository,
            CompetitionRepository competitionRepository,
            AcademicGroupRepository academicGroupRepository
    ) {
        this(
                studentRepository,
                userRepository,
                labScoreService,
                gradingService,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                competitionRepository,
                academicGroupRepository,
                null
        );
    }

    @Autowired
    public LeaderboardService(
            StudentRepository studentRepository,
            UserRepository userRepository,
            LabScoreService labScoreService,
            GradingService gradingService,
            AttemptRepository attemptRepository,
            QuizAttemptRepository quizAttemptRepository,
            TestRepository testRepository,
            PromoCodeRepository promoCodeRepository,
            PromoCodeClaimRepository promoCodeClaimRepository,
            ScoreAdjustmentRepository scoreAdjustmentRepository,
            CompetitionRepository competitionRepository,
            AcademicGroupRepository academicGroupRepository,
            @Autowired(required = false) TransactionTemplate transactionTemplate
    ) {
        this.studentRepository = studentRepository;
        this.userRepository = userRepository;
        this.labScoreService = labScoreService;
        this.gradingService = gradingService;
        this.attemptRepository = attemptRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.testRepository = testRepository;
        this.promoCodeRepository = promoCodeRepository;
        this.promoCodeClaimRepository = promoCodeClaimRepository;
        this.scoreAdjustmentRepository = scoreAdjustmentRepository;
        this.competitionRepository = competitionRepository;
        this.academicGroupRepository = academicGroupRepository;
        this.transactionTemplate = transactionTemplate;

        this.heartbeatScheduler.scheduleWithFixedDelay(
                this::safeHeartbeatSubscribers,
                HEARTBEAT_INTERVAL_SECONDS,
                HEARTBEAT_INTERVAL_SECONDS,
                TimeUnit.SECONDS
        );
    }

    public record LeaderboardEntry(
            UUID studentId,
            String username,
            String groupName,
            int ctfScore,
            int solvedCount,
            double lPercent,
            double kPercent,
            double cPercent,
            double sScore,
            Integer recommendedGrade,
            boolean isEligible
    ) {
    }

    public SseEmitter subscribe(String scopeType, UUID scopeId) {
        return subscribe(scopeType, scopeId, null);
    }

    public SseEmitter subscribe(String scopeType, UUID scopeId, Instant tokenExpiresAt) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = resolveIsAdmin(auth);
        String username = resolveUsername(auth);
        UUID userId = resolveDirectUserId(auth);
        UUID studentId = runInTransaction(() -> resolveStudentId(auth, username));
        if (userId == null && username != null && !username.isBlank()) {
            userId = runInTransaction(() -> resolveCurrentUserId(auth));
        }

        Subscriber subscriber = new Subscriber(
                emitter,
                scopeType,
                scopeId,
                userId,
                isAdmin,
                studentId,
                username,
                tokenExpiresAt,
                false,
                new AtomicBoolean(false)
        );
        registerSubscriber(subscriber);

        try {
            ProjectionContext context = getOrBuildProjectionContext();
            List<LeaderboardEntry> initialSnapshot =
                    projectForViewer(context, scopeType, scopeId, isAdmin, studentId, username);
            if (!sendSingleSync(subscriber, SseEmitter.event().name("INIT").data(initialSnapshot))) {
                evictSubscriber(subscriber);
            }
        } catch (Exception e) {
            evictSubscriber(subscriber);
        }

        return emitter;
    }

    public SseEmitter subscribeEvents() {
        return subscribeEvents(null);
    }

    public SseEmitter subscribeEvents(Instant tokenExpiresAt) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        UUID userId = resolveDirectUserId(auth);
        boolean isAdmin = resolveIsAdmin(auth);
        String username = resolveUsername(auth);

        Subscriber subscriber = new Subscriber(
                emitter,
                null,
                null,
                userId,
                isAdmin,
                null,
                username,
                tokenExpiresAt,
                true,
                new AtomicBoolean(false)
        );
        registerSubscriber(subscriber);

        try {
            if (!sendSingleSync(subscriber, SseEmitter.event().comment("connected"))) {
                evictSubscriber(subscriber);
            }
        } catch (Exception e) {
            evictSubscriber(subscriber);
        }

        return emitter;
    }

    int getActiveSubscriberCount() {
        return subscribers.size();
    }

    public void invalidateProjectionCache() {
        cachedProjection = null;
    }

    public void broadcastUpdate() {
        invalidateProjectionCache();
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        invalidateProjectionCache();
                        scheduleBroadcast();
                    }
                }
            );
        } else {
            scheduleBroadcast();
        }
    }

    private void scheduleBroadcast() {
        if (subscribers.isEmpty()) {
            return;
        }
        broadcastPending.set(true);
        if (broadcastRunning.compareAndSet(false, true)) {
            sseExecutor.execute(this::drainBroadcasts);
        }
    }

    private void drainBroadcasts() {
        try {
            while (broadcastPending.getAndSet(false)) {
                executeBroadcastSync();
            }
        } finally {
            broadcastRunning.set(false);
            if (broadcastPending.get() && broadcastRunning.compareAndSet(false, true)) {
                sseExecutor.execute(this::drainBroadcasts);
            }
        }
    }

    void executeBroadcastSync() {
        if (subscribers.isEmpty()) {
            return;
        }

        boolean anyLiveSubscriber = subscribers.stream().anyMatch(sub -> !sub.eventsOnly());
        if (!anyLiveSubscriber) {
            evictUnauthorizedSubscribersFromDb();
            return;
        }

        ProjectionContext context = refreshProjectionCache();
        Instant now = Instant.now();

        List<Subscriber> revokedSubscribers = new ArrayList<>();
        for (Subscriber sub : subscribers) {
            if (!isSubscriberAuthorized(sub, context.usersById(), context.studentsByUserId(), now)) {
                revokedSubscribers.add(sub);
            }
        }
        evictSubscribers(revokedSubscribers);

        List<Subscriber> leaderboardSubscribers = subscribers.stream()
                .filter(sub -> !sub.eventsOnly())
                .toList();
        if (leaderboardSubscribers.isEmpty()) {
            return;
        }

        Map<String, List<LeaderboardEntry>> adminSharedCache = new HashMap<>();
        List<OutboundMessage> messages = new ArrayList<>(leaderboardSubscribers.size());

        for (Subscriber sub : leaderboardSubscribers) {
            List<LeaderboardEntry> snapshot;
            if (sub.isAdmin() && !context.leaderboardHiddenGlobally()) {
                String cacheKey = "ADMIN|"
                        + (sub.scopeType() == null ? "GLOBAL" : sub.scopeType().toUpperCase(Locale.ROOT))
                        + "|" + (sub.scopeId() == null ? "ALL" : sub.scopeId());
                snapshot = adminSharedCache.computeIfAbsent(cacheKey, k -> projectForViewer(
                        context,
                        sub.scopeType(),
                        sub.scopeId(),
                        true,
                        sub.studentId(),
                        sub.username()
                ));
            } else {
                snapshot = projectForViewer(
                        context,
                        sub.scopeType(),
                        sub.scopeId(),
                        sub.isAdmin(),
                        sub.studentId(),
                        sub.username()
                );
            }
            messages.add(new OutboundMessage(sub, SseEmitter.event().name("UPDATE").data(snapshot)));
        }

        dispatchEventsInParallel(messages);
    }

    public void broadcastFirstBlood(String username, String challengeTitle) {
        broadcastFirstBlood(null, username, challengeTitle);
    }

    public void broadcastFirstBlood(UUID challengeId, String username, String challengeTitle) {
        if (subscribers.isEmpty()) {
            return;
        }
        Map<String, String> data = new LinkedHashMap<>();
        if (challengeId != null) {
            data.put("challengeId", challengeId.toString());
        }
        data.put("username", username != null ? username : "Student");
        data.put("challengeTitle", challengeTitle != null ? challengeTitle : "");
        Map<String, String> payload = Collections.unmodifiableMap(data);

        List<Subscriber> snapshotSubscribers = List.copyOf(subscribers);
        sseExecutor.execute(() -> {
            Instant now = Instant.now();
            List<Subscriber> expired = new ArrayList<>();
            List<OutboundMessage> messages = new ArrayList<>(snapshotSubscribers.size());
            for (Subscriber sub : snapshotSubscribers) {
                if (sub.tokenExpiresAt() != null && !sub.tokenExpiresAt().isAfter(now)) {
                    expired.add(sub);
                } else {
                    messages.add(new OutboundMessage(sub, SseEmitter.event().name("FIRST_BLOOD").data(payload)));
                }
            }
            evictSubscribers(expired);
            dispatchEventsInParallel(messages);
        });
    }

    private void safeHeartbeatSubscribers() {
        try {
            heartbeatSubscribers();
        } catch (Exception e) {
            log.debug("SSE heartbeat iteration failed", e);
        }
    }

    void heartbeatSubscribers() {
        if (subscribers.isEmpty()) {
            return;
        }
        evictUnauthorizedSubscribersFromDb();
        List<Subscriber> active = List.copyOf(subscribers);
        if (active.isEmpty()) {
            return;
        }
        List<OutboundMessage> pings = active.stream()
                .map(sub -> new OutboundMessage(sub, SseEmitter.event().comment("ping")))
                .toList();
        dispatchEventsInParallel(pings);
    }

    private void evictUnauthorizedSubscribersFromDb() {
        Instant now = Instant.now();
        Set<UUID> userIds = subscribers.stream()
                .map(Subscriber::userId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());

        Map<UUID, User> usersById = Collections.emptyMap();
        Map<UUID, Student> studentsByUserId = Collections.emptyMap();

        if (!userIds.isEmpty()) {
            record AuthSnapshot(Map<UUID, User> users, Map<UUID, Student> students) {
            }
            AuthSnapshot snapshot = runInTransaction(() -> {
                List<User> loadedUsers = userRepository.findAllById(userIds);
                Map<UUID, User> uMap = loadedUsers == null
                        ? Collections.emptyMap()
                        : loadedUsers.stream().collect(Collectors.toMap(User::getId, Function.identity(), (a, b) -> a));
                List<Student> loadedStudents = studentRepository.findAllByUserIdIn(userIds);
                Map<UUID, Student> sMap = loadedStudents == null
                        ? Collections.emptyMap()
                        : loadedStudents.stream()
                                .filter(s -> s.getUserId() != null)
                                .collect(Collectors.toMap(Student::getUserId, Function.identity(), (a, b) -> a));
                return new AuthSnapshot(uMap, sMap);
            });
            if (snapshot != null) {
                usersById = snapshot.users();
                studentsByUserId = snapshot.students();
            }
        }

        List<Subscriber> revoked = new ArrayList<>();
        for (Subscriber sub : subscribers) {
            if (!isSubscriberAuthorized(sub, usersById, studentsByUserId, now)) {
                revoked.add(sub);
            }
        }
        evictSubscribers(revoked);
    }

    private boolean isSubscriberAuthorized(
            Subscriber sub,
            Map<UUID, User> usersById,
            Map<UUID, Student> studentsByUserId,
            Instant now
    ) {
        if (sub.tokenExpiresAt() != null && !sub.tokenExpiresAt().isAfter(now)) {
            return false;
        }
        if (sub.userId() == null) {
            return true;
        }
        User user = usersById.get(sub.userId());
        if (user == null
                || user.getStatus() == UserStatus.BLOCKED
                || (user.getStatus() != null && (!user.isEnabled() || !user.isAccountNonLocked()))) {
            return false;
        }
        boolean currentIsAdmin = user.getRole() == Role.ADMIN || user.getRole() == Role.INSTRUCTOR;
        if (currentIsAdmin != sub.isAdmin()) {
            return false;
        }
        if (user.getRole() == Role.STUDENT) {
            Student linkedStudent = studentsByUserId.get(sub.userId());
            if (linkedStudent != null && linkedStudent.getStatus() == StudentStatus.BLOCKED) {
                return false;
            }
            if (!sub.eventsOnly()) {
                UUID currentStudentId = linkedStudent != null ? linkedStudent.getId() : null;
                if (!Objects.equals(currentStudentId, sub.studentId())) {
                    return false;
                }
            }
        }
        return true;
    }

    private void registerSubscriber(Subscriber subscriber) {
        SseEmitter emitter = subscriber.emitter();
        emitter.onCompletion(() -> subscribers.remove(subscriber));
        emitter.onTimeout(() -> evictSubscriber(subscriber));
        emitter.onError(e -> evictSubscriber(subscriber));

        if (subscriber.userId() != null || (subscriber.username() != null && !subscriber.username().isBlank())) {
            List<Subscriber> sameUserSubs = subscribers.stream()
                    .filter(existing -> isSameSubscriberIdentity(existing, subscriber))
                    .toList();
            if (sameUserSubs.size() >= MAX_SUBSCRIPTIONS_PER_USER) {
                int toEvict = sameUserSubs.size() - MAX_SUBSCRIPTIONS_PER_USER + 1;
                evictSubscribers(sameUserSubs.subList(0, toEvict));
            }
        }

        while (subscribers.size() >= MAX_SUBSCRIPTIONS_GLOBAL && !subscribers.isEmpty()) {
            evictSubscriber(subscribers.get(0));
        }

        subscribers.add(subscriber);
    }

    private static boolean isSameSubscriberIdentity(Subscriber a, Subscriber b) {
        if (a.userId() != null && b.userId() != null) {
            return a.userId().equals(b.userId());
        }
        if (a.userId() == null && b.userId() == null
                && a.username() != null && b.username() != null) {
            return a.username().equalsIgnoreCase(b.username());
        }
        return false;
    }

    private void evictSubscribers(List<Subscriber> toEvict) {
        if (toEvict == null || toEvict.isEmpty()) {
            return;
        }
        subscribers.removeAll(toEvict);
        for (Subscriber sub : toEvict) {
            completeQuietly(sub.emitter());
        }
    }

    private void evictSubscriber(Subscriber sub) {
        if (sub == null) {
            return;
        }
        subscribers.remove(sub);
        completeQuietly(sub.emitter());
    }

    private static void completeQuietly(SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (Exception ignored) {
        }
    }

    private boolean sendSingleSync(Subscriber sub, SseEmitter.SseEventBuilder event) {
        if (!sub.sending().compareAndSet(false, true)) {
            return false;
        }
        try {
            sub.emitter().send(event);
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            sub.sending().set(false);
        }
    }

    private void dispatchEventsInParallel(List<OutboundMessage> messages) {
        if (messages == null || messages.isEmpty()) {
            return;
        }
        List<Subscriber> deadSubscribers = Collections.synchronizedList(new ArrayList<>());
        List<CompletableFuture<Void>> futures = new ArrayList<>(messages.size());

        for (OutboundMessage msg : messages) {
            Subscriber sub = msg.subscriber();
            if (!sub.sending().compareAndSet(false, true)) {
                deadSubscribers.add(sub);
                continue;
            }
            CompletableFuture<Void> future = CompletableFuture
                    .runAsync(() -> {
                        try {
                            sub.emitter().send(msg.event());
                        } catch (Exception e) {
                            deadSubscribers.add(sub);
                        } finally {
                            sub.sending().set(false);
                        }
                    }, sseSendExecutor)
                    .orTimeout(SEND_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .exceptionally(ex -> {
                        deadSubscribers.add(sub);
                        return null;
                    });
            futures.add(future);
        }

        if (!futures.isEmpty()) {
            CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).join();
        }
        if (!deadSubscribers.isEmpty()) {
            evictSubscribers(deadSubscribers);
        }
    }

    private ProjectionContext getOrBuildProjectionContext() {
        CachedProjection existing = cachedProjection;
        long nowNanos = System.nanoTime();
        if (existing != null && (nowNanos - existing.createdAtNanos()) < PROJECTION_CACHE_TTL_NANOS) {
            return existing.context();
        }
        synchronized (projectionCacheLock) {
            existing = cachedProjection;
            nowNanos = System.nanoTime();
            if (existing != null && (nowNanos - existing.createdAtNanos()) < PROJECTION_CACHE_TTL_NANOS) {
                return existing.context();
            }
            ProjectionContext built = runInTransaction(this::buildProjectionContext);
            cachedProjection = new CachedProjection(built, System.nanoTime());
            return built;
        }
    }

    private ProjectionContext refreshProjectionCache() {
        synchronized (projectionCacheLock) {
            ProjectionContext built = runInTransaction(this::buildProjectionContext);
            cachedProjection = new CachedProjection(built, System.nanoTime());
            return built;
        }
    }

    @Transactional(readOnly = true)
    public List<LeaderboardEntry> getLeaderboardSnapshot(String scopeType, UUID scopeId) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = resolveIsAdmin(auth);
        String currentUsername = resolveUsername(auth);
        UUID currentStudentId = resolveStudentId(auth, currentUsername);
        ProjectionContext context = getOrBuildProjectionContext();
        return projectForViewer(context, scopeType, scopeId, isAdmin, currentStudentId, currentUsername);
    }

    private List<LeaderboardEntry> projectForViewer(
            ProjectionContext context,
            String scopeType,
            UUID scopeId,
            boolean isAdmin,
            UUID viewerStudentId,
            String viewerUsername
    ) {
        boolean filterGroup = scopeType != null && scopeId != null && "GROUP".equalsIgnoreCase(scopeType);
        boolean filterFlow = scopeType != null && scopeId != null && "FLOW".equalsIgnoreCase(scopeType);

        List<LeaderboardEntry> result = new ArrayList<>(context.rows().size());
        for (ComputedRow row : context.rows()) {
            if (filterGroup && !scopeId.equals(row.groupId())) {
                continue;
            }
            if (filterFlow && !scopeId.equals(row.streamId())) {
                continue;
            }
            if (!isAdmin) {
                if (row.status() == StudentStatus.OUT_OF_RATING
                        || row.status() == StudentStatus.BLOCKED
                        || row.status() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                    continue;
                }
                if (row.userId() == null) {
                    continue;
                }
                if (row.individuallyHidden()) {
                    continue;
                }
            }

            boolean isCurrentUser = (viewerStudentId != null && viewerStudentId.equals(row.studentId()))
                    || (row.studentUsername() != null && viewerUsername != null
                    && row.studentUsername().equalsIgnoreCase(viewerUsername));
            if (context.leaderboardHiddenGlobally() && !isAdmin && !isCurrentUser) {
                continue;
            }

            if (isAdmin) {
                result.add(row.adminEntry());
            } else if (isCurrentUser) {
                result.add(row.ownStudentEntry());
            } else {
                result.add(row.publicMaskedEntry());
            }
        }
        return result;
    }

    private ProjectionContext buildProjectionContext() {
        List<Student> allStudents = studentRepository.findAll();
        List<QuizAttempt> allQuizzes = quizAttemptRepository.findAll();
        List<Test> allTests = testRepository.findAll();
        Map<UUID, Test> testMap = allTests.stream()
                .collect(Collectors.toMap(Test::getId, Function.identity(), (a, b) -> a));
        List<QuizQuestion> allQuestions = quizQuestionRepository != null
                ? quizQuestionRepository.findAll()
                : Collections.emptyList();
        List<AcademicGroup> allGroups = academicGroupRepository.findAll();
        Map<UUID, AcademicGroup> groupMap = allGroups.stream()
                .collect(Collectors.toMap(AcademicGroup::getId, Function.identity(), (a, b) -> a));
        Map<UUID, String> groupIdToGroupName = allGroups.stream()
                .collect(Collectors.toMap(AcademicGroup::getId, AcademicGroup::getName, (a, b) -> a));

        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(allQuestions);
        Map<Optional<UUID>, KtScoreCalculator.KtMaxProfile> ktMaxProfilesByFlow =
                KtScoreCalculator.computeMaxProfilesByFlow(
                        allStudents,
                        groupMap,
                        allTests,
                        allQuizzes,
                        questionPointsByTestId
                );
        KtScoreCalculator.KtMaxProfile defaultKtMaxProfile = ktMaxProfilesByFlow.get(Optional.empty());

        List<User> allUsers = userRepository.findAll();
        Map<UUID, User> usersById = allUsers.stream()
                .filter(u -> u.getId() != null)
                .collect(Collectors.toMap(User::getId, Function.identity(), (a, b) -> a));
        Map<UUID, String> userIdToUsername = allUsers.stream()
                .filter(u -> u.getId() != null)
                .collect(Collectors.toMap(
                        User::getId,
                        u -> (u.getUsername() != null && !u.getUsername().isBlank()) ? u.getUsername() : u.getEmail(),
                        (a, b) -> a
                ));
        Map<UUID, Student> studentsByUserId = allStudents.stream()
                .filter(s -> s.getUserId() != null)
                .collect(Collectors.toMap(Student::getUserId, Function.identity(), (a, b) -> a));

        List<Competition> competitions = competitionRepository.findAll();
        Instant now = Instant.now();
        Competition activeComp = StudentScoreCalculator.selectActiveCompetition(competitions, now);
        List<Object[]> competitionTaskPoolRows = competitionRepository.findAllCompetitionTaskPools();
        List<Object[]> testTaskIdRows = testRepository.findAllTestTaskIds();
        StudentScoreCalculator.CompetitionTaskScope taskScope =
                StudentScoreCalculator.buildTaskScope(activeComp, competitions, allTests, competitionTaskPoolRows, testTaskIdRows);
        boolean leaderboardHiddenGlobally = activeComp != null && activeComp.isLeaderboardHidden();

        List<Attempt> allAttempts = attemptRepository.findAll();
        Map<UUID, List<Attempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));

        Map<UUID, List<QuizAttempt>> quizzesByStudent = allQuizzes.stream()
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId));

        List<PromoCodeClaim> allClaims = promoCodeClaimRepository.findAllWithPromoCode();
        Map<UUID, List<PromoCodeClaim>> claimsByStudent = allClaims.stream()
                .collect(Collectors.groupingBy(PromoCodeClaim::getStudentId));

        List<ScoreAdjustment> allAdjustments = scoreAdjustmentRepository.findAll();
        Map<UUID, List<ScoreAdjustment>> adjustmentsByStudent = allAdjustments.stream()
                .collect(Collectors.groupingBy(ScoreAdjustment::getStudentId));

        int ctfNorm = courseSettingsService != null
                ? courseSettingsService.getCtfNorm()
                : StudentScoreCalculator.DEFAULT_CTF_NORM;

        List<UUID> allStudentIds = allStudents.stream()
                .map(Student::getId)
                .filter(Objects::nonNull)
                .toList();
        Map<UUID, LabScoreService.StudentLabSummary> labSummaries =
                labScoreService.getLabSummariesForStudents(allStudentIds);
        if (labSummaries == null) {
            labSummaries = Collections.emptyMap();
        }
        Optional<List<GradingScale>> preloadedScales = gradingService.loadPreloadedScales();
        if (preloadedScales == null) {
            preloadedScales = Optional.empty();
        }

        Map<UUID, Instant> studentLastTxTime = new HashMap<>();
        Map<UUID, Long> studentWrongAttempts = new HashMap<>();
        List<ComputedRow> computedRows = new ArrayList<>(allStudents.size());

        for (Student student : allStudents) {
            boolean isIndividuallyHidden = activeComp != null
                    && activeComp.getHiddenStudentIds() != null
                    && activeComp.getHiddenStudentIds().contains(student.getId());

            String studentUsername = student.getUserId() != null ? userIdToUsername.get(student.getUserId()) : null;
            String adminDisplayName = resolveAdminDisplayName(student, studentUsername);
            String publicDisplayName = resolvePublicDisplayName(studentUsername);

            AcademicGroup studentGroup = student.getGroupId() != null ? groupMap.get(student.getGroupId()) : null;
            UUID studentFlowId = studentGroup != null ? studentGroup.getStreamId() : null;
            KtScoreCalculator.KtMaxProfile ktMaxProfile = ktMaxProfilesByFlow.getOrDefault(
                    Optional.ofNullable(studentFlowId),
                    defaultKtMaxProfile
            );
            String groupName = student.getGroupId() != null
                    ? groupIdToGroupName.getOrDefault(student.getGroupId(), "Без группы")
                    : "Без группы";

            boolean isDisqualified = student.getStatus() == StudentStatus.DISQUALIFIED;
            List<Attempt> studentAttempts = isDisqualified
                    ? Collections.emptyList()
                    : StudentScoreCalculator.filterRelevantAttempts(
                            attemptsByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                            taskScope
                    );
            List<QuizAttempt> studentQuizzes = isDisqualified
                    ? Collections.emptyList()
                    : quizzesByStudent.getOrDefault(student.getId(), Collections.emptyList());
            List<PromoCodeClaim> claims = isDisqualified
                    ? Collections.emptyList()
                    : claimsByStudent.getOrDefault(student.getId(), Collections.emptyList());
            List<ScoreAdjustment> adjustments = isDisqualified
                    ? Collections.emptyList()
                    : StudentScoreCalculator.filterRelevantAdjustments(
                            adjustmentsByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                            activeComp
                    );

            double bLab = 0.0;
            boolean labEligible = false;
            if (!isDisqualified) {
                long wrongAttemptsCount = studentAttempts.stream().filter(a -> !a.isCorrect()).count();
                studentWrongAttempts.put(student.getId(), wrongAttemptsCount);

                Instant lastTx = null;
                for (Attempt a : studentAttempts) {
                    if (a.isCorrect() && a.getSubmittedAt() != null
                            && (lastTx == null || a.getSubmittedAt().isAfter(lastTx))) {
                        lastTx = a.getSubmittedAt();
                    }
                }
                for (PromoCodeClaim claim : claims) {
                    if (claim.getClaimedAt() != null && (lastTx == null || claim.getClaimedAt().isAfter(lastTx))) {
                        lastTx = claim.getClaimedAt();
                    }
                }
                for (ScoreAdjustment adj : adjustments) {
                    if (adj.getCreatedAt() != null && (lastTx == null || adj.getCreatedAt().isAfter(lastTx))) {
                        lastTx = adj.getCreatedAt();
                    }
                }
                if (lastTx != null) {
                    studentLastTxTime.put(student.getId(), lastTx);
                }

                LabScoreService.StudentLabSummary labSummary = labSummaries.get(student.getId());
                bLab = labSummary != null ? labSummary.finalScore() : labScoreService.getFinalLabScore(student.getId());
                labEligible = labSummary != null ? labSummary.isEligible() : labScoreService.isEligible(student.getId());
            }

            StudentScoreCalculator.StudentMetrics metrics = StudentScoreCalculator.calculateMetrics(
                    student,
                    bLab,
                    labEligible,
                    studentAttempts,
                    studentQuizzes,
                    testMap,
                    ktMaxProfile,
                    activeComp,
                    taskScope,
                    claims,
                    adjustments,
                    studentFlowId,
                    gradingService,
                    preloadedScales,
                    ctfNorm
            );

            LeaderboardEntry adminEntry = new LeaderboardEntry(
                    student.getId(),
                    adminDisplayName,
                    groupName,
                    metrics.ctfScore(),
                    metrics.solvedCount(),
                    metrics.lPercent(),
                    metrics.ktResult().kPercent(),
                    metrics.cPercent(),
                    metrics.sScore(),
                    metrics.recommendedGrade(),
                    metrics.isEligible()
            );

            LeaderboardEntry ownStudentEntry = new LeaderboardEntry(
                    student.getId(),
                    publicDisplayName,
                    groupName,
                    metrics.ctfScore(),
                    metrics.solvedCount(),
                    metrics.lPercent(),
                    metrics.ktResult().kPercent(),
                    metrics.cPercent(),
                    metrics.sScore(),
                    metrics.recommendedGrade(),
                    metrics.isEligible()
            );

            LeaderboardEntry publicMaskedEntry = new LeaderboardEntry(
                    null,
                    publicDisplayName,
                    groupName,
                    metrics.ctfScore(),
                    metrics.solvedCount(),
                    0.0,
                    0.0,
                    metrics.cPercent(),
                    0.0,
                    null,
                    false
            );

            computedRows.add(new ComputedRow(
                    student.getId(),
                    student.getUserId(),
                    student.getGroupId(),
                    studentFlowId,
                    student.getStatus(),
                    isIndividuallyHidden,
                    studentUsername,
                    adminEntry,
                    ownStudentEntry,
                    publicMaskedEntry
            ));
        }

        computedRows.sort((r1, r2) -> {
            LeaderboardEntry e1 = r1.adminEntry();
            LeaderboardEntry e2 = r2.adminEntry();
            int scoreCompare = Integer.compare(e2.ctfScore(), e1.ctfScore());
            if (scoreCompare != 0) {
                return scoreCompare;
            }
            Instant t1 = studentLastTxTime.get(r1.studentId());
            Instant t2 = studentLastTxTime.get(r2.studentId());
            if (t1 != null && t2 != null) {
                int timeCompare = t1.compareTo(t2);
                if (timeCompare != 0) {
                    return timeCompare;
                }
            } else if (t1 != null) {
                return -1;
            } else if (t2 != null) {
                return 1;
            }

            long w1 = studentWrongAttempts.getOrDefault(r1.studentId(), 0L);
            long w2 = studentWrongAttempts.getOrDefault(r2.studentId(), 0L);
            int wrongCompare = Long.compare(w1, w2);
            if (wrongCompare != 0) {
                return wrongCompare;
            }

            return e1.username().compareToIgnoreCase(e2.username());
        });

        return new ProjectionContext(leaderboardHiddenGlobally, computedRows, usersById, studentsByUserId);
    }

    /**
     * Never exposes {@code studentCode} (secret registration identifier) in any leaderboard entry (#53).
     */
    private String resolveAdminDisplayName(Student student, String username) {
        if (username != null && !username.isBlank()) {
            return username;
        }
        String fullName = student.getFullName();
        if (fullName != null && !fullName.isBlank()
                && !"Студент".equals(fullName)
                && !"Student New".equals(fullName)) {
            return fullName;
        }
        return "Непривязанный студент";
    }

    private String resolvePublicDisplayName(String username) {
        if (username != null && !username.isBlank()) {
            return username;
        }
        return "Участник";
    }

    public UUID resolveCurrentUserId(Authentication auth) {
        UUID direct = resolveDirectUserId(auth);
        if (direct != null) {
            return direct;
        }
        String username = resolveUsername(auth);
        if (username != null && !username.isBlank()) {
            return userRepository.findByUsername(username)
                    .or(() -> userRepository.findByEmail(username))
                    .map(User::getId)
                    .orElse(null);
        }
        return null;
    }

    private UUID resolveDirectUserId(Authentication auth) {
        if (auth != null && auth.getPrincipal() instanceof User u) {
            return u.getId();
        }
        return null;
    }

    private boolean resolveIsAdmin(Authentication auth) {
        if (auth == null) {
            return false;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getRole() == Role.ADMIN || u.getRole() == Role.INSTRUCTOR;
        }
        return auth.getAuthorities().stream().anyMatch(a -> {
            String r = a.getAuthority();
            return "ROLE_ADMIN".equals(r) || "ADMIN".equals(r)
                    || "ROLE_INSTRUCTOR".equals(r) || "INSTRUCTOR".equals(r);
        });
    }

    private String resolveUsername(Authentication auth) {
        if (auth == null) {
            return null;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getUsername() != null ? u.getUsername() : u.getEmail();
        }
        return auth.getName();
    }

    private UUID resolveStudentId(Authentication auth, String username) {
        if (auth == null) {
            return null;
        }
        if (auth.getPrincipal() instanceof User u && u.getId() != null) {
            return studentRepository.findByUserId(u.getId()).map(Student::getId).orElse(null);
        }
        if (username != null && !username.isBlank()) {
            return userRepository.findByUsername(username)
                    .or(() -> userRepository.findByEmail(username))
                    .flatMap(u -> studentRepository.findByUserId(u.getId()))
                    .map(Student::getId)
                    .orElse(null);
        }
        return null;
    }

    private <T> T runInTransaction(Supplier<T> supplier) {
        if (transactionTemplate != null) {
            return transactionTemplate.execute(status -> supplier.get());
        }
        return supplier.get();
    }
}
