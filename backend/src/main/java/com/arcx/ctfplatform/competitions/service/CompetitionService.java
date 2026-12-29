package com.arcx.ctfplatform.competitions.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.hibernate.Hibernate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.dto.CompetitionRequest;
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.dto.RequiredTestAccessDto;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService.CompetitionAccessStatus;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.notifications.service.NotificationTimeFormatter;
import org.springframework.jdbc.core.simple.JdbcClient;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

@Service
public class CompetitionService {

    private static final Logger log = LoggerFactory.getLogger(CompetitionService.class);

    private final CompetitionRepository competitionRepository;
    private final CtfTaskRepository ctfTaskRepository;
    private final IMapping<Competition, CompetitionResponse> competitionMapper;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;

    private AttemptRepository attemptRepository;
    private StudentRepository studentRepository;
    private UserRepository userRepository;
    private TestRepository testRepository;
    @Autowired(required = false)
    private QuizAttemptRepository quizAttemptRepository;
    @Autowired(required = false)
    private CompetitionAccessService competitionAccessService;
    private LeaderboardService leaderboardService;
    private FileStorageService fileStorageService;
    @Autowired(required = false)
    private AcademicFlowRepository academicFlowRepository;
    @Autowired(required = false)
    private AcademicGroupRepository academicGroupRepository;
    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;
    @Autowired(required = false)
    private JdbcClient jdbcClient;
    @Autowired(required = false)
    private NotificationTimeFormatter timeFormatter;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public void setJdbcClient(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void setTimeFormatter(NotificationTimeFormatter timeFormatter) {
        this.timeFormatter = timeFormatter;
    }

    public void setAcademicFlowRepository(AcademicFlowRepository academicFlowRepository) {
        this.academicFlowRepository = academicFlowRepository;
    }

    public void setAcademicGroupRepository(AcademicGroupRepository academicGroupRepository) {
        this.academicGroupRepository = academicGroupRepository;
    }

    public void setAttemptRepository(AttemptRepository attemptRepository) {
        this.attemptRepository = attemptRepository;
    }

    public void setStudentRepository(StudentRepository studentRepository) {
        this.studentRepository = studentRepository;
    }

    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public void setTestRepository(TestRepository testRepository) {
        this.testRepository = testRepository;
    }

    public void setQuizAttemptRepository(QuizAttemptRepository quizAttemptRepository) {
        this.quizAttemptRepository = quizAttemptRepository;
    }

    public void setCompetitionAccessService(CompetitionAccessService competitionAccessService) {
        this.competitionAccessService = competitionAccessService;
    }

    public void setLeaderboardService(LeaderboardService leaderboardService) {
        this.leaderboardService = leaderboardService;
    }

    public void setFileStorageService(FileStorageService fileStorageService) {
        this.fileStorageService = fileStorageService;
    }

    public CompetitionService(
            CompetitionRepository competitionRepository,
            CtfTaskRepository ctfTaskRepository,
            IMapping<Competition, CompetitionResponse> competitionMapper
    ) {
        this(competitionRepository, ctfTaskRepository, competitionMapper, null, null, null, null, null, null, null);
    }

    public CompetitionService(
            CompetitionRepository competitionRepository,
            CtfTaskRepository ctfTaskRepository,
            IMapping<Competition, CompetitionResponse> competitionMapper,
            ScoreAdjustmentRepository scoreAdjustmentRepository
    ) {
        this(competitionRepository, ctfTaskRepository, competitionMapper, scoreAdjustmentRepository, null, null, null, null, null, null);
    }

    public CompetitionService(
            CompetitionRepository competitionRepository,
            CtfTaskRepository ctfTaskRepository,
            IMapping<Competition, CompetitionResponse> competitionMapper,
            ScoreAdjustmentRepository scoreAdjustmentRepository,
            AttemptRepository attemptRepository,
            StudentRepository studentRepository,
            UserRepository userRepository
    ) {
        this(competitionRepository, ctfTaskRepository, competitionMapper, scoreAdjustmentRepository,
                attemptRepository, studentRepository, userRepository, null, null, null);
    }

    @Autowired
    public CompetitionService(
            CompetitionRepository competitionRepository,
            CtfTaskRepository ctfTaskRepository,
            IMapping<Competition, CompetitionResponse> competitionMapper,
            @Autowired(required = false) ScoreAdjustmentRepository scoreAdjustmentRepository,
            @Autowired(required = false) AttemptRepository attemptRepository,
            @Autowired(required = false) StudentRepository studentRepository,
            @Autowired(required = false) UserRepository userRepository,
            @Autowired(required = false) TestRepository testRepository,
            @Autowired(required = false) LeaderboardService leaderboardService,
            @Autowired(required = false) FileStorageService fileStorageService
    ) {
        this.competitionRepository = competitionRepository;
        this.ctfTaskRepository = ctfTaskRepository;
        this.competitionMapper = competitionMapper;
        this.scoreAdjustmentRepository = scoreAdjustmentRepository;
        this.attemptRepository = attemptRepository;
        this.studentRepository = studentRepository;
        this.userRepository = userRepository;
        this.testRepository = testRepository;
        this.leaderboardService = leaderboardService;
        this.fileStorageService = fileStorageService;
    }

    @Transactional(readOnly = true)
    public List<CompetitionResponse> getCompetitionsForUser(User user) {
        return getCompetitionsForUser(user, true);
    }

    @Transactional(readOnly = true)
    public List<CompetitionResponse> getCompetitionsForUser(User user, boolean includeTasks) {
        if (isAdminOrInstructor(user)) {
            return getAllCompetitionsForAdmin(includeTasks);
        }
        List<Competition> comps = competitionRepository.findAll();
        if (comps == null || comps.isEmpty()) {
            comps = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
        }
        Student student = resolveStudent(user);
        AudienceScope.StudentAudience studentAudience = student != null
                ? AudienceScope.resolveFromStudent(student, null)
                : AudienceScope.StudentAudience.NONE;
        comps = comps == null ? Collections.emptyList() : comps.stream()
                .filter(Objects::nonNull)
                .filter(c -> c.getStatus() != CompetitionStatus.DRAFT)
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, studentAudience))
                .toList();
        Map<UUID, CompetitionAccessStatus> accessByCompId = evaluateAccessForStudent(comps, student, studentAudience);
        if (!includeTasks) {
            return comps.stream()
                    .filter(Objects::nonNull)
                    .map(c -> {
                        CompetitionAccessStatus access = accessByCompId.getOrDefault(
                                c.getId(), CompetitionAccessStatus.UNLOCKED);
                        return new CompetitionResponse(
                                c.getId(),
                                c.getTitle(),
                                c.getDescription(),
                                c.getStartDate(),
                                c.getEndDate(),
                                c.getStatus(),
                                c.getCreatedAt(),
                                c.isSumTestPoints(),
                                c.isLeaderboardHidden(),
                                Collections.emptyList(),
                                Collections.emptyList(),
                                Collections.emptyList(),
                                0,
                                c.getVisibilityScope() != null ? c.getVisibilityScope() : VisibilityScope.ALL,
                                AudienceScope.extractFlowIds(c.getTargetFlows()),
                                AudienceScope.extractFlowNames(c.getTargetFlows()),
                                AudienceScope.extractGroupIds(c.getTargetGroups()),
                                AudienceScope.extractGroupNames(c.getTargetGroups()),
                                c.isTestMode(),
                                access.accessLocked(),
                                access.requiredTests()
                        );
                    })
                    .toList();
        }
        boolean allowTasks = canStudentViewTasks(student);
        List<CompetitionResponse> sanitized = competitionMapper.mappingList(comps).stream()
                .map(resp -> sanitizeForStudent(
                        resp,
                        allowTasks,
                        accessByCompId.getOrDefault(resp.id(), CompetitionAccessStatus.UNLOCKED)
                ))
                .toList();
        return enrichCompetitionsWithSolveStats(sanitized, true);
    }

    @Transactional(readOnly = true)
    public List<CompetitionResponse> getAllCompetitionsForAdmin() {
        return getAllCompetitionsForAdmin(true);
    }

    @Transactional(readOnly = true)
    public List<CompetitionResponse> getAllCompetitionsForAdmin(boolean includeTasks) {
        List<Competition> comps = competitionRepository.findAll();
        if (includeTasks) {
            return enrichCompetitionsWithSolveStats(competitionMapper.mappingList(comps), false);
        }
        List<Object[]> rows = competitionRepository.findAllCompetitionTaskIds();
        Map<UUID, List<UUID>> taskIdsByComp = new HashMap<>();
        if (rows != null) {
            for (Object[] row : rows) {
                if (row == null || row.length < 2) {
                    continue;
                }
                UUID compId = toUuid(row[0]);
                UUID taskId = toUuid(row[1]);
                if (compId != null && taskId != null) {
                    taskIdsByComp.computeIfAbsent(compId, k -> new ArrayList<>()).add(taskId);
                }
            }
        }
        boolean rowsEmpty = rows == null || rows.isEmpty();
        return comps.stream()
                .filter(Objects::nonNull)
                .map(c -> {
                    List<UUID> linkedIds = taskIdsByComp.getOrDefault(c.getId(), Collections.emptyList());
                    if (linkedIds.isEmpty() && rowsEmpty && Hibernate.isInitialized(c.getTasks()) && c.getTasks() != null) {
                        linkedIds = c.getTasks().stream()
                                .filter(Objects::nonNull)
                                .map(CtfTask::getId)
                                .filter(Objects::nonNull)
                                .toList();
                    }
                    return new CompetitionResponse(
                            c.getId(),
                            c.getTitle(),
                            c.getDescription(),
                            c.getStartDate(),
                            c.getEndDate(),
                            c.getStatus(),
                            c.getCreatedAt(),
                            c.isSumTestPoints(),
                            c.isLeaderboardHidden(),
                            c.getHiddenStudentIds(),
                            Collections.emptyList(),
                            linkedIds,
                            linkedIds.size(),
                            c.getVisibilityScope() != null ? c.getVisibilityScope() : VisibilityScope.ALL,
                            AudienceScope.extractFlowIds(c.getTargetFlows()),
                            AudienceScope.extractFlowNames(c.getTargetFlows()),
                            AudienceScope.extractGroupIds(c.getTargetGroups()),
                            AudienceScope.extractGroupNames(c.getTargetGroups()),
                            c.isTestMode()
                    );
                })
                .toList();
    }

    private static UUID toUuid(Object value) {
        if (value instanceof UUID uuid) {
            return uuid;
        }
        if (value instanceof String str && !str.isBlank()) {
            try {
                return UUID.fromString(str.trim());
            } catch (IllegalArgumentException ignored) {
                return null;
            }
        }
        return null;
    }

    @Transactional(readOnly = true)
    public CompetitionResponse getCompetitionById(UUID id) {
        Competition competition = competitionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Competition not found"));
        CompetitionResponse mapped = competitionMapper.mapping(competition);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && !isAdminOrInstructor(null)) {
            Student student = resolveStudent(null);
            AudienceScope.StudentAudience audience = student != null
                    ? AudienceScope.resolveFromStudent(student, null)
                    : AudienceScope.StudentAudience.NONE;
            if (competition.getStatus() == CompetitionStatus.DRAFT
                    || !AudienceScope.isCompetitionVisibleToStudent(competition, audience)) {
                throw new AccessDeniedException("Competition is not available");
            }
            boolean allowTasks = canStudentViewTasks(student);
            CompetitionAccessStatus access = evaluateAccessForStudent(List.of(competition), student, audience)
                    .getOrDefault(competition.getId(), CompetitionAccessStatus.UNLOCKED);
            return enrichCompetitionWithSolveStats(sanitizeForStudent(mapped, allowTasks, access), true);
        }
        return enrichCompetitionWithSolveStats(mapped, false);
    }

    @Transactional(readOnly = true)
    public CompetitionResponse getCompetitionByIdForUser(UUID id, User user) {
        Competition competition = competitionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Competition not found"));
        CompetitionResponse mapped = competitionMapper.mapping(competition);
        if (!isAdminOrInstructor(user)) {
            Student student = resolveStudent(user);
            AudienceScope.StudentAudience audience = student != null
                    ? AudienceScope.resolveFromStudent(student, null)
                    : AudienceScope.StudentAudience.NONE;
            if (competition.getStatus() == CompetitionStatus.DRAFT
                    || !AudienceScope.isCompetitionVisibleToStudent(competition, audience)) {
                throw new AccessDeniedException("Competition is not available");
            }
            boolean allowTasks = canStudentViewTasks(student);
            CompetitionAccessStatus access = evaluateAccessForStudent(List.of(competition), student, audience)
                    .getOrDefault(competition.getId(), CompetitionAccessStatus.UNLOCKED);
            return enrichCompetitionWithSolveStats(sanitizeForStudent(mapped, allowTasks, access), true);
        }
        return enrichCompetitionWithSolveStats(mapped, false);
    }

    private CompetitionResponse enrichCompetitionWithSolveStats(CompetitionResponse response, boolean forStudent) {
        if (response == null) {
            return null;
        }
        List<CompetitionResponse> enriched = enrichCompetitionsWithSolveStats(List.of(response), forStudent);
        return enriched.isEmpty() ? response : enriched.get(0);
    }

    private List<CompetitionResponse> enrichCompetitionsWithSolveStats(List<CompetitionResponse> responses, boolean forStudent) {
        if (responses == null || responses.isEmpty() || attemptRepository == null) {
            return responses;
        }
        List<UUID> taskIds = responses.stream()
                .filter(Objects::nonNull)
                .filter(c -> !(forStudent && c.leaderboardHidden()))
                .flatMap(c -> c.tasks() != null ? c.tasks().stream() : java.util.stream.Stream.empty())
                .filter(Objects::nonNull)
                .map(CtfTaskResponse::id)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        record CompTaskKey(UUID competitionId, UUID taskId) {}
        Map<CompTaskKey, Long> solvedCountsByCompTask = new HashMap<>();
        Map<UUID, Long> fallbackSolvedCounts = new HashMap<>();
        boolean useScopedCounts = false;
        if (!taskIds.isEmpty()) {
            List<Object[]> scopedRows = attemptRepository.countCorrectAttemptsByCompetitionIdAndTaskIdIn(taskIds);
            if (scopedRows != null && !scopedRows.isEmpty()) {
                useScopedCounts = true;
                for (Object[] row : scopedRows) {
                    if (row != null && row.length >= 3 && row[1] instanceof UUID tid && row[2] instanceof Number cnt) {
                        UUID cid = row[0] instanceof UUID u ? u : null;
                        solvedCountsByCompTask.merge(new CompTaskKey(cid, tid), cnt.longValue(), Long::sum);
                    }
                }
            } else {
                List<Object[]> rows = attemptRepository.countCorrectAttemptsByTaskIdIn(taskIds);
                if (rows != null) {
                    for (Object[] row : rows) {
                        if (row != null && row.length >= 2 && row[0] instanceof UUID tid && row[1] instanceof Number cnt) {
                            fallbackSolvedCounts.put(tid, cnt.longValue());
                        }
                    }
                }
            }
        }
        final boolean scopedAvailable = useScopedCounts;
        return responses.stream()
                .map(comp -> {
                    if (comp == null || comp.tasks() == null || comp.tasks().isEmpty()) {
                        return comp;
                    }
                    boolean hideStats = forStudent && comp.leaderboardHidden();
                    List<CtfTaskResponse> enrichedTasks = comp.tasks().stream()
                            .map(t -> {
                                if (t == null || t.id() == null) {
                                    return t;
                                }
                                long count = 0L;
                                if (!hideStats) {
                                    if (scopedAvailable) {
                                        count = solvedCountsByCompTask.getOrDefault(new CompTaskKey(comp.id(), t.id()), 0L)
                                                + (comp.testMode() ? 0L : solvedCountsByCompTask.getOrDefault(new CompTaskKey(null, t.id()), 0L));
                                    } else {
                                        count = fallbackSolvedCounts.getOrDefault(t.id(), 0L);
                                    }
                                }
                                return t.withSolveStats(count);
                            })
                            .toList();
                    return new CompetitionResponse(
                            comp.id(),
                            comp.title(),
                            comp.description(),
                            comp.startDate(),
                            comp.endDate(),
                            comp.status(),
                            comp.createdAt(),
                            comp.sumTestPoints(),
                            comp.leaderboardHidden(),
                            comp.hiddenStudentIds(),
                            enrichedTasks,
                            enrichedTasks.stream().filter(Objects::nonNull).map(CtfTaskResponse::id).filter(Objects::nonNull).toList(),
                            enrichedTasks.size(),
                            comp.visibilityScope(),
                            comp.targetFlowIds(),
                            comp.targetFlowNames(),
                            comp.targetGroupIds(),
                            comp.targetGroupNames(),
                            comp.testMode(),
                            comp.accessLocked(),
                            comp.requiredTests()
                    );
                })
                .toList();
    }

    @Transactional
    public CompetitionResponse createCompetition(CompetitionRequest request) {
        validateDates(request.startDate(), request.endDate());
        AudienceScope.ResolvedTargets targets = AudienceScope.resolveTargets(
                request.visibilityScope(),
                request.targetFlowIds(),
                request.targetGroupIds(),
                academicFlowRepository,
                academicGroupRepository
        );

        Competition competition = Competition.builder()
                .title(request.title())
                .description(request.description())
                .startDate(request.startDate())
                .endDate(request.endDate())
                .status(request.status())
                .sumTestPoints(request.sumTestPoints())
                .leaderboardHidden(request.leaderboardHidden())
                .testMode(request.testMode())
                .hiddenStudentIds(request.hiddenStudentIds() != null ? request.hiddenStudentIds() : new java.util.ArrayList<>())
                .visibilityScope(targets.scope())
                .targetFlows(targets.flows())
                .targetGroups(targets.groups())
                .build();

        if (request.taskIds() != null) {
            applyTaskLinks(competition, request.taskIds());
        }

        Competition saved = competitionRepository.save(competition);
        if (saved.getStatus() == CompetitionStatus.ACTIVE) {
            competitionRepository.flush();
            publishCompetitionStageOnActivation(saved, Instant.now());
        }
        broadcastLeaderboard();
        return competitionMapper.mapping(saved);
    }

    @Transactional
    public CompetitionResponse updateCompetition(UUID id, CompetitionRequest request) {
        Competition competition = competitionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Competition not found"));

        validateDates(request.startDate(), request.endDate());
        AudienceScope.ResolvedTargets targets = AudienceScope.resolveTargets(
                request.visibilityScope(),
                request.targetFlowIds(),
                request.targetGroupIds(),
                academicFlowRepository,
                academicGroupRepository
        );

        CompetitionStatus previousStatus = competition.getStatus();
        Instant previousStartDate = competition.getStartDate();
        Set<UUID> previousRecipients = previousStatus == CompetitionStatus.ACTIVE
                ? new LinkedHashSet<>(resolveCompetitionRecipients(competition))
                : Collections.emptySet();

        competition.setTitle(request.title());
        competition.setDescription(request.description());
        competition.setStartDate(request.startDate());
        competition.setEndDate(request.endDate());
        competition.setStatus(request.status());
        competition.setSumTestPoints(request.sumTestPoints());
        competition.setLeaderboardHidden(request.leaderboardHidden());
        competition.setTestMode(request.testMode());
        competition.setHiddenStudentIds(request.hiddenStudentIds() != null ? request.hiddenStudentIds() : new java.util.ArrayList<>());
        competition.setVisibilityScope(targets.scope());
        competition.setTargetFlows(targets.flows());
        competition.setTargetGroups(targets.groups());

        if (request.taskIds() != null) {
            applyTaskLinks(competition, request.taskIds());
        }

        Competition updated = competitionRepository.save(competition);
        Instant now = Instant.now();
        if (previousStatus != CompetitionStatus.ACTIVE && updated.getStatus() == CompetitionStatus.ACTIVE) {
            publishCompetitionStageOnActivation(updated, now);
        } else if (previousStatus == CompetitionStatus.ACTIVE && updated.getStatus() == CompetitionStatus.ACTIVE) {
            boolean startDateChangedToFuture = updated.getStartDate() != null
                    && !Objects.equals(previousStartDate, updated.getStartDate())
                    && updated.getStartDate().isAfter(now);
            if (startDateChangedToFuture) {
                publishCompetitionStageOnActivation(updated, now);
            } else {
                List<UUID> addedRecipients = resolveCompetitionRecipients(updated).stream()
                        .filter(uid -> !previousRecipients.contains(uid))
                        .toList();
                if (!addedRecipients.isEmpty()) {
                    publishCompetitionStageForRecipients(updated, addedRecipients, now, false);
                }
            }
        }
        broadcastLeaderboard();
        return competitionMapper.mapping(updated);
    }

    @Transactional
    public CompetitionResponse cloneCompetition(UUID id) {
        Competition source = competitionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Competition not found"));

        String copyTitle = appendCopySuffix(source.getTitle(), 200);
        Competition copy = Competition.builder()
                .title(copyTitle)
                .description(source.getDescription())
                .startDate(source.getStartDate())
                .endDate(source.getEndDate())
                .status(CompetitionStatus.DRAFT)
                .sumTestPoints(source.isSumTestPoints())
                .leaderboardHidden(source.isLeaderboardHidden())
                .testMode(source.isTestMode())
                .hiddenStudentIds(source.getHiddenStudentIds() != null
                        ? new ArrayList<>(source.getHiddenStudentIds())
                        : new ArrayList<>())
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

        Competition saved = competitionRepository.save(copy);
        broadcastLeaderboard();
        return competitionMapper.mapping(saved);
    }

    private static String appendCopySuffix(String title, int maxLength) {
        String suffix = " (копия)";
        String base = title != null ? title.trim() : "";
        if (base.length() + suffix.length() <= maxLength) {
            return base + suffix;
        }
        return base.substring(0, Math.max(0, maxLength - suffix.length())).trim() + suffix;
    }

    @Transactional
    public void deleteCompetition(UUID id) {
        Competition competition = competitionRepository.findById(id).orElse(null);
        Set<UUID> exclusiveTaskIds = resolveExclusiveTaskIds(competition, id);

        List<String> filesToDelete = new ArrayList<>();
        if (attemptRepository != null) {
            List<String> compFiles = attemptRepository.findFilePathsByCompetitionId(id);
            if (compFiles != null) {
                compFiles.stream().filter(Objects::nonNull).forEach(filesToDelete::add);
            }
            if (!exclusiveTaskIds.isEmpty()) {
                List<String> legacyFiles = attemptRepository.findFilePathsByCompetitionIdIsNullAndTaskIdIn(exclusiveTaskIds);
                if (legacyFiles != null) {
                    legacyFiles.stream().filter(Objects::nonNull).forEach(filesToDelete::add);
                }
            }
            attemptRepository.deleteByCompetitionId(id);
            if (!exclusiveTaskIds.isEmpty()) {
                attemptRepository.deleteByCompetitionIdIsNullAndTaskIdIn(exclusiveTaskIds);
            }
        }
        if (scoreAdjustmentRepository != null) {
            scoreAdjustmentRepository.deleteByCompetitionId(id);
        }
        competitionRepository.deleteById(id);
        deleteFilesAfterCommit(filesToDelete);
        broadcastLeaderboard();
    }

    @Transactional
    public void linkTasksToCompetition(UUID competitionId, List<UUID> taskIds) {
        Competition competition = competitionRepository.findById(competitionId)
                .orElseThrow(() -> new IllegalArgumentException("Competition not found"));

        applyTaskLinks(competition, taskIds);
        competitionRepository.save(competition);
        broadcastLeaderboard();
    }

    private void applyTaskLinks(Competition competition, List<UUID> taskIds) {
        if (taskIds == null || taskIds.isEmpty()) {
            competition.setTasks(new LinkedHashSet<>());
            return;
        }
        List<CtfTask> tasks = ctfTaskRepository.findAllById(taskIds);
        competition.setTasks(new LinkedHashSet<>(tasks));
    }

    private Set<UUID> resolveExclusiveTaskIds(Competition competition, UUID competitionId) {
        if (competition == null || competition.getTasks() == null || competition.getTasks().isEmpty()) {
            return Collections.emptySet();
        }
        Set<UUID> candidateTaskIds = new HashSet<>();
        for (CtfTask task : competition.getTasks()) {
            if (task != null && task.getId() != null) {
                candidateTaskIds.add(task.getId());
            }
        }
        if (candidateTaskIds.isEmpty()) {
            return Collections.emptySet();
        }
        List<Competition> allCompetitions = competitionRepository.findAll();
        if (allCompetitions != null) {
            for (Competition other : allCompetitions) {
                if (other == null || Objects.equals(competitionId, other.getId()) || other.getTasks() == null) {
                    continue;
                }
                for (CtfTask task : other.getTasks()) {
                    if (task != null && task.getId() != null) {
                        candidateTaskIds.remove(task.getId());
                    }
                }
            }
        }
        if (testRepository != null && !candidateTaskIds.isEmpty()) {
            List<Test> allTests = testRepository.findAll();
            if (allTests != null) {
                for (Test test : allTests) {
                    if (test == null || test.getTasks() == null) {
                        continue;
                    }
                    for (CtfTask task : test.getTasks()) {
                        if (task != null && task.getId() != null) {
                            candidateTaskIds.remove(task.getId());
                        }
                    }
                }
            }
        }
        return candidateTaskIds;
    }

    private void deleteFilesAfterCommit(List<String> paths) {
        if (fileStorageService == null || paths == null || paths.isEmpty()) {
            return;
        }
        List<String> snapshot = List.copyOf(paths);
        Runnable cleanup = () -> snapshot.forEach(fileStorageService::deleteQuietly);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cleanup.run();
                }
            });
        } else {
            cleanup.run();
        }
    }

    private void broadcastLeaderboard() {
        if (leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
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

    private Student resolveStudent(User user) {
        if (studentRepository == null) {
            return null;
        }
        UUID userId = resolveUserId(user);
        if (userId == null) {
            return null;
        }
        return studentRepository.findByUserId(userId).orElse(null);
    }

    private boolean canStudentViewTasks(Student student) {
        if (student == null) {
            return false;
        }
        return student.getStatus() == StudentStatus.ACTIVE || student.getStatus() == StudentStatus.OUT_OF_RATING;
    }

    private Map<UUID, CompetitionAccessStatus> evaluateAccessForStudent(
            Collection<Competition> comps,
            Student student,
            AudienceScope.StudentAudience audience
    ) {
        if (competitionAccessService != null) {
            return competitionAccessService.evaluateAll(comps, student, audience);
        }
        return CompetitionAccessService.evaluateAll(
                comps, student, audience, testRepository, quizAttemptRepository);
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

    private CompetitionResponse sanitizeForStudent(
            CompetitionResponse resp,
            boolean allowTasks,
            CompetitionAccessStatus access
    ) {
        if (resp == null) {
            return null;
        }
        Instant now = Instant.now();
        boolean isActive = resp.status() == CompetitionStatus.ACTIVE;
        boolean startsOk = resp.startDate() == null || !now.isBefore(resp.startDate());
        boolean endsOk = resp.endDate() == null || !now.isAfter(resp.endDate());
        boolean windowOpen = isActive && startsOk && endsOk;
        boolean locked = access != null && access.accessLocked();
        List<RequiredTestAccessDto> reqTests = access != null && access.requiredTests() != null
                ? access.requiredTests()
                : Collections.emptyList();
        List<CtfTaskResponse> nonReserveTasks = resp.tasks() != null
                ? resp.tasks().stream()
                    .filter(t -> t != null && !"RESERVE".equalsIgnoreCase(t.pool()))
                    .toList()
                : Collections.emptyList();
        List<CtfTaskResponse> visibleTasks = (allowTasks && windowOpen && !locked)
                ? nonReserveTasks
                : Collections.emptyList();
        int tasksCount = (allowTasks && windowOpen && !locked)
                ? visibleTasks.size()
                : ((locked && windowOpen) ? nonReserveTasks.size() : 0);
        return new CompetitionResponse(
                resp.id(),
                resp.title(),
                resp.description(),
                resp.startDate(),
                resp.endDate(),
                resp.status(),
                resp.createdAt(),
                resp.sumTestPoints(),
                resp.leaderboardHidden(),
                Collections.emptyList(),
                visibleTasks,
                visibleTasks.stream().filter(Objects::nonNull).map(CtfTaskResponse::id).filter(Objects::nonNull).toList(),
                tasksCount,
                resp.visibilityScope(),
                resp.targetFlowIds(),
                resp.targetFlowNames(),
                resp.targetGroupIds(),
                resp.targetGroupNames(),
                resp.testMode(),
                locked,
                reqTests
        );
    }

    private void validateDates(Instant startDate, Instant endDate) {
        if (startDate != null && endDate != null && startDate.isAfter(endDate)) {
            throw new IllegalArgumentException("startDate cannot be after endDate");
        }
    }

    List<UUID> resolveCompetitionRecipients(Competition competition) {
        if (studentRepository == null || competition == null) {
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
                .filter(s -> AudienceScope.isCompetitionVisibleToStudent(
                        competition,
                        AudienceScope.resolveFromStudent(s, null)
                ))
                .map(Student::getUserId)
                .distinct()
                .toList();
    }

    boolean recordDispatchIfAbsent(UUID competitionId, NotificationType eventType, Instant targetTime) {
        if (jdbcClient == null || competitionId == null || eventType == null || targetTime == null) {
            return true;
        }
        int updated = jdbcClient.sql("""
                INSERT INTO competition_notification_dispatches(competition_id, event_type, target_time)
                VALUES (?, ?, ?)
                ON CONFLICT (competition_id, event_type, target_time) DO NOTHING
                """).params(
                competitionId,
                eventType.name(),
                java.sql.Timestamp.from(targetTime)
        ).update();
        return updated > 0;
    }

    String buildCompetitionLink(Competition competition) {
        return competition != null && competition.getId() != null
                ? "/participant/competitions/" + competition.getId()
                : "/participant/ctf";
    }

    String formatTime(Instant instant) {
        return timeFormatter != null
                ? timeFormatter.format(instant)
                : NotificationTimeFormatter.formatDefault(instant);
    }

    void publishCompetitionEvent(
            Competition competition,
            Collection<UUID> recipientIds,
            NotificationType type,
            String title,
            String body
    ) {
        if (eventPublisher == null || competition == null || recipientIds == null || recipientIds.isEmpty()) {
            return;
        }
        try {
            eventPublisher.publishEvent(NotificationEvent.forUsers(
                    recipientIds,
                    type,
                    title,
                    body,
                    buildCompetitionLink(competition)
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt competition lifecycle
        }
    }

    private void publishCompetitionStageOnActivation(Competition competition, Instant now) {
        if (eventPublisher == null || studentRepository == null || competition == null) {
            return;
        }
        try {
            List<UUID> recipients = resolveCompetitionRecipients(competition);
            if (recipients.isEmpty()) {
                return;
            }
            publishCompetitionStageForRecipients(competition, recipients, now, true);
        } catch (RuntimeException ex) {
            log.warn("Failed to publish notification stage for competition id={}", competition.getId(), ex);
        }
    }

    private void publishCompetitionStageForRecipients(
            Competition competition,
            List<UUID> recipients,
            Instant now,
            boolean deduplicate
    ) {
        Instant start = competition.getStartDate();
        Instant end = competition.getEndDate();
        if (end != null && !end.isAfter(now)) {
            return;
        }
        NotificationType type;
        String title;
        String body;
        Instant targetTime;
        if (start == null || !start.isAfter(now)) {
            type = NotificationType.COMPETITION_OPENED;
            targetTime = start != null ? start : (competition.getCreatedAt() != null ? competition.getCreatedAt() : now);
            title = "Открыто соревнование: " + competition.getTitle();
            if (end != null) {
                body = "Окончание: " + formatTime(end)
                        + (competition.getDescription() != null && !competition.getDescription().isBlank()
                        ? " · " + competition.getDescription().trim() : "");
            } else {
                body = competition.getDescription();
            }
        } else if (!start.isAfter(now.plusSeconds(3600))) {
            type = NotificationType.COMPETITION_STARTING_SOON;
            targetTime = start;
            title = "Скоро старт CTF: " + competition.getTitle();
            body = formatCompetitionScheduleBody(start, end);
        } else {
            type = NotificationType.COMPETITION_SCHEDULED;
            targetTime = start;
            title = "Запланирован CTF: " + competition.getTitle();
            body = formatCompetitionScheduleBody(start, end);
        }
        if (deduplicate && !recordDispatchIfAbsent(competition.getId(), type, targetTime)) {
            return;
        }
        publishCompetitionEvent(competition, recipients, type, title, body);
    }

    String formatCompetitionScheduleBody(Instant start, Instant end) {
        StringBuilder sb = new StringBuilder();
        if (start != null) {
            sb.append("Начало: ").append(formatTime(start));
        }
        if (end != null) {
            if (!sb.isEmpty()) {
                sb.append(" · ");
            }
            sb.append("Окончание: ").append(formatTime(end));
        }
        return sb.toString();
    }
}
