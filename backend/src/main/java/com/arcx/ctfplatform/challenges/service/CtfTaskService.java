package com.arcx.ctfplatform.challenges.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.attempts.repository.StudentTaskOpenRepository;
import com.arcx.ctfplatform.challenges.dto.CtfTaskRequest;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.dto.TaskAttachedMaterialDto;
import com.arcx.ctfplatform.challenges.dto.TaskBulkActionRequest;
import com.arcx.ctfplatform.challenges.dto.TaskMaterialContentResponse;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.entity.CtfTaskMaterial;
import com.arcx.ctfplatform.challenges.entity.TaskType;
import com.arcx.ctfplatform.challenges.repository.CtfTaskMaterialRepository;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.security.FlagHashService;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService.CompetitionAccessStatus;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.QuizService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

@Service
public class CtfTaskService {

    private final CtfTaskRepository ctfTaskRepository;
    private final IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper;
    private final CompetitionRepository competitionRepository;
    private final TestRepository testRepository;

    private AttemptRepository attemptRepository;
    private StudentRepository studentRepository;
    private QuizAttemptRepository quizAttemptRepository;
    private UserRepository userRepository;

    @Autowired(required = false)
    private StudentTaskOpenRepository studentTaskOpenRepository;

    @Autowired(required = false)
    private FlagHashService flagHashService;

    @Autowired(required = false)
    private CompetitionAccessService competitionAccessService;

    @Autowired(required = false)
    private CtfTaskMaterialRepository ctfTaskMaterialRepository;

    @Autowired(required = false)
    private CourseMaterialRepository courseMaterialRepository;

    @Autowired(required = false)
    private FileStorageService fileStorageService;

    public void setCtfTaskMaterialRepository(CtfTaskMaterialRepository ctfTaskMaterialRepository) {
        this.ctfTaskMaterialRepository = ctfTaskMaterialRepository;
    }

    public void setCourseMaterialRepository(CourseMaterialRepository courseMaterialRepository) {
        this.courseMaterialRepository = courseMaterialRepository;
    }

    public void setFileStorageService(FileStorageService fileStorageService) {
        this.fileStorageService = fileStorageService;
    }

    public void setFlagHashService(FlagHashService flagHashService) {
        this.flagHashService = flagHashService;
    }

    public void setCompetitionAccessService(CompetitionAccessService competitionAccessService) {
        this.competitionAccessService = competitionAccessService;
    }

    public void setAttemptRepository(AttemptRepository attemptRepository) {
        this.attemptRepository = attemptRepository;
    }

    public void setStudentRepository(StudentRepository studentRepository) {
        this.studentRepository = studentRepository;
    }

    public void setQuizAttemptRepository(QuizAttemptRepository quizAttemptRepository) {
        this.quizAttemptRepository = quizAttemptRepository;
    }

    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public void setStudentTaskOpenRepository(StudentTaskOpenRepository studentTaskOpenRepository) {
        this.studentTaskOpenRepository = studentTaskOpenRepository;
    }

    public CtfTaskService(
            CtfTaskRepository ctfTaskRepository,
            IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper
    ) {
        this(ctfTaskRepository, ctfTaskMapper, null, null, null, null, null, null);
    }

    public CtfTaskService(
            CtfTaskRepository ctfTaskRepository,
            IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper,
            CompetitionRepository competitionRepository,
            TestRepository testRepository
    ) {
        this(ctfTaskRepository, ctfTaskMapper, competitionRepository, testRepository, null, null, null, null);
    }

    @Autowired
    public CtfTaskService(
            CtfTaskRepository ctfTaskRepository,
            IMapping<CtfTask, CtfTaskResponse> ctfTaskMapper,
            @Autowired(required = false) CompetitionRepository competitionRepository,
            @Autowired(required = false) TestRepository testRepository,
            @Autowired(required = false) AttemptRepository attemptRepository,
            @Autowired(required = false) StudentRepository studentRepository,
            @Autowired(required = false) QuizAttemptRepository quizAttemptRepository,
            @Autowired(required = false) UserRepository userRepository
    ) {
        this.ctfTaskRepository = ctfTaskRepository;
        this.ctfTaskMapper = ctfTaskMapper;
        this.competitionRepository = competitionRepository;
        this.testRepository = testRepository;
        this.attemptRepository = attemptRepository;
        this.studentRepository = studentRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<CtfTaskResponse> getAllTasks() {
        if (shouldFilterForStudent()) {
            return getStudentVisibleTasks();
        }
        List<CtfTask> all = ctfTaskRepository.findAll();
        return enrichWithAttachedMaterials(enrichWithSolveStats(ctfTaskMapper.mappingList(all), false));
    }

    @Transactional(readOnly = true)
    public List<CtfTaskResponse> getStudentVisibleTasks() {
        Set<UUID> allowedIds = getStudentAccessibleTaskIds();
        if (allowedIds.isEmpty()) {
            return Collections.emptyList();
        }
        List<CtfTask> visible = ctfTaskRepository.findAllById(allowedIds);
        return enrichWithAttachedMaterials(enrichWithSolveStats(ctfTaskMapper.mappingList(visible), true));
    }

    @Transactional
    public CtfTaskResponse getTaskById(UUID id) {
        return getTaskById(id, null);
    }

    @Transactional
    public CtfTaskResponse getTaskById(UUID id, UUID competitionId) {
        CtfTask task = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));
        boolean forStudent = shouldFilterForStudent();
        Competition resolvedComp = null;
        if (forStudent) {
            if (competitionId != null) {
                resolvedComp = resolveRequestedActiveCompetitionForTask(task, competitionId);
            } else if (!getStudentAccessibleTaskIds().contains(task.getId())) {
                throw new AccessDeniedException("Task is not available");
            }
            recordStudentTaskOpen(task.getId(), resolvedComp, competitionId != null);
        }
        return enrichWithAttachedMaterials(
                enrichWithSolveStats(ctfTaskMapper.mapping(task), forStudent, resolvedComp, competitionId)
        );
    }

    @Transactional
    public CtfTaskResponse getStudentVisibleTaskById(UUID id) {
        return getStudentVisibleTaskById(id, null);
    }

    @Transactional
    public CtfTaskResponse getStudentVisibleTaskById(UUID id, UUID competitionId) {
        CtfTask task = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));
        Competition resolvedComp = null;
        if (competitionId != null) {
            resolvedComp = resolveRequestedActiveCompetitionForTask(task, competitionId);
        } else if (!getStudentAccessibleTaskIds().contains(task.getId())) {
            throw new AccessDeniedException("Task is not available");
        }
        recordStudentTaskOpen(task.getId(), resolvedComp, competitionId != null);
        return enrichWithAttachedMaterials(
                enrichWithSolveStats(ctfTaskMapper.mapping(task), true, resolvedComp, competitionId)
        );
    }

    private void recordStudentTaskOpen(UUID taskId, Competition resolvedComp, boolean explicitCompetition) {
        if (studentTaskOpenRepository == null || taskId == null) {
            return;
        }
        if (resolvedComp != null && resolvedComp.isTestMode()) {
            return;
        }
        Student student = resolveCurrentEligibleStudent();
        if (student == null || student.getId() == null) {
            return;
        }
        if (attemptRepository != null) {
            boolean alreadySolved = (explicitCompetition && resolvedComp != null && resolvedComp.getId() != null)
                    ? attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(
                            taskId, student.getId(), resolvedComp.getId(), true)
                    : attemptRepository.existsByTaskIdAndStudentIdAndIsCorrect(taskId, student.getId(), true);
            if (alreadySolved) {
                return;
            }
        }
        studentTaskOpenRepository.recordFirstOpenIfAbsent(UUID.randomUUID(), student.getId(), taskId, Instant.now());
    }

    private CtfTaskResponse enrichWithSolveStats(
            CtfTaskResponse response,
            boolean forStudent,
            Competition resolvedComp,
            UUID requestedCompetitionId
    ) {
        if (response == null || response.id() == null || attemptRepository == null) {
            return response;
        }
        if (forStudent) {
            if (resolvedComp != null) {
                if (resolvedComp.isLeaderboardHidden()) {
                    return response.withSolveStats(0L);
                }
                long solvedCount = attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(
                        response.id(), resolvedComp.getId(), true);
                return response.withSolveStats(solvedCount);
            }
            if (isLeaderboardFrozen()) {
                return response.withSolveStats(0L);
            }
            long solvedCount;
            if (competitionRepository != null) {
                Competition activeComp = resolveActiveCompetitionForTask(response.id());
                if (activeComp != null && activeComp.getId() != null) {
                    solvedCount = attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(
                            response.id(), activeComp.getId(), true);
                } else {
                    solvedCount = attemptRepository.countByTaskIdAndIsCorrect(response.id(), true);
                }
            } else {
                solvedCount = attemptRepository.countByTaskIdAndIsCorrect(response.id(), true);
            }
            return response.withSolveStats(solvedCount);
        }
        long solvedCount = requestedCompetitionId != null
                ? attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(response.id(), requestedCompetitionId, true)
                : attemptRepository.countByTaskIdAndIsCorrect(response.id(), true);
        return response.withSolveStats(solvedCount);
    }

    private Competition resolveRequestedActiveCompetitionForTask(CtfTask task, UUID competitionId) {
        Student student = resolveCurrentEligibleStudent();
        if (student == null) {
            throw new AccessDeniedException("Task is not available");
        }
        if (task == null || task.getId() == null || "RESERVE".equalsIgnoreCase(task.getPool())) {
            throw new AccessDeniedException("Task is not available");
        }
        if (competitionRepository == null) {
            throw new AccessDeniedException("Task is not available");
        }
        AudienceScope.StudentAudience audience = AudienceScope.resolveFromStudent(student, null);
        List<Competition> activeComps = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
        if (activeComps == null || activeComps.isEmpty()) {
            List<Competition> all = competitionRepository.findAll();
            activeComps = all == null ? List.of() : all.stream()
                    .filter(c -> c != null && c.getStatus() == CompetitionStatus.ACTIVE)
                    .toList();
        }
        Instant now = Instant.now();
        return activeComps.stream()
                .filter(Objects::nonNull)
                .filter(c -> competitionId.equals(c.getId()))
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, audience))
                .filter(c -> (c.getStartDate() == null || !now.isBefore(c.getStartDate()))
                        && (c.getEndDate() == null || !now.isAfter(c.getEndDate())))
                .filter(c -> c.getTasks() != null && c.getTasks().stream()
                        .anyMatch(t -> t != null && task.getId().equals(t.getId())))
                .findFirst()
                .orElseThrow(() -> new AccessDeniedException("Task is not available"));
    }

    private Competition resolveActiveCompetitionForTask(UUID taskId) {
        if (competitionRepository == null || taskId == null) {
            return null;
        }
        Student student = resolveCurrentEligibleStudent();
        AudienceScope.StudentAudience audience = student != null
                ? AudienceScope.resolveFromStudent(student, null)
                : AudienceScope.StudentAudience.NONE;
        List<Competition> activeComps = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
        if (activeComps == null || activeComps.isEmpty()) {
            return null;
        }
        List<Competition> matching = activeComps.stream()
                .filter(Objects::nonNull)
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, audience))
                .filter(c -> c.getTasks() != null && c.getTasks().stream()
                        .anyMatch(t -> t != null && taskId.equals(t.getId())))
                .toList();
        if (matching.isEmpty()) {
            return null;
        }
        Map<UUID, CompetitionAccessStatus> accessByCompId =
                evaluateCompetitionAccess(matching, student, audience);
        List<Competition> unlockedMatching = matching.stream()
                .filter(c -> accessByCompId.getOrDefault(c.getId(), CompetitionAccessStatus.UNLOCKED).unlocked())
                .toList();
        if (unlockedMatching.isEmpty()) {
            return null;
        }
        Instant now = Instant.now();
        Competition rated = com.arcx.ctfplatform.academic.service.StudentScoreCalculator
                .selectActiveRatedCompetition(unlockedMatching, now);
        return rated != null ? rated
                : com.arcx.ctfplatform.academic.service.StudentScoreCalculator.selectActiveCompetition(unlockedMatching, now);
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
        Student student = resolveCurrentEligibleStudent();
        AudienceScope.StudentAudience audience = student != null
                ? AudienceScope.resolveFromStudent(student, null)
                : AudienceScope.StudentAudience.NONE;
        List<Competition> activeVisible = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE).stream()
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, audience))
                .toList();
        List<Competition> ratedVisible = activeVisible.stream()
                .filter(c -> !c.isTestMode())
                .toList();
        List<Competition> relevant = ratedVisible.isEmpty() ? activeVisible : ratedVisible;
        return relevant.stream().anyMatch(Competition::isLeaderboardHidden);
    }

    @Transactional
    public CtfTaskResponse createTask(CtfTaskRequest request) {
        TaskType effectiveType = request.taskType() != null ? request.taskType() : TaskType.FLAG;
        if (effectiveType == TaskType.FILE_UPLOAD) {
            throw new IllegalArgumentException("FILE_UPLOAD task type is not supported");
        }
        if (effectiveType == TaskType.FLAG && (request.flag() == null || request.flag().isBlank())) {
            throw new IllegalArgumentException("Flag is required for FLAG tasks");
        }

        CtfTask task = new CtfTask();
        task.setTitle(request.title());
        task.setDescription(request.description());
        task.setCategory(request.category());
        task.setDifficulty(request.difficulty());
        task.setBaseScore(request.baseScore());
        task.setMaxScore(request.maxScore() != null && request.maxScore() > 0 ? request.maxScore() : request.baseScore());
        task.setFirstBloodOnly(Boolean.TRUE.equals(request.isFirstBloodOnly()));
        task.setTaskType(effectiveType);
        task.setFlag(hashFlagForStorage(request.flag()));
        if (request.attachments() != null) {
            Map<String, Object> att = new HashMap<>();
            att.put("files", new ArrayList<>(request.attachments()));
            task.setAttachments(att);
        }
        String normalizedTaskCode = normalizeOptional(request.taskCode());
        if (normalizedTaskCode != null && ctfTaskRepository.findByTaskCodeIgnoreCase(normalizedTaskCode).isPresent()) {
            throw new IllegalArgumentException("Task with this task_id already exists: " + normalizedTaskCode);
        }
        task.setTaskCode(normalizedTaskCode);
        task.setBankId(normalizeBankId(request.bankId()));
        task.setPool(normalizePool(request.pool()));
        task.setWave(request.wave());
        task.setSolutionInternal(normalizeOptional(request.solutionInternal()));

        CtfTask savedTask = ctfTaskRepository.save(task);
        if (request.materialIds() != null) {
            syncTaskMaterials(savedTask.getId(), request.materialIds());
        }
        return enrichWithAttachedMaterials(ctfTaskMapper.mapping(savedTask));
    }

    @Transactional
    public CtfTaskResponse updateTask(UUID id, CtfTaskRequest request) {
        CtfTask task = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));

        TaskType effectiveType = request.taskType() != null
                ? request.taskType()
                : (task.getTaskType() != null ? task.getTaskType() : TaskType.FLAG);
        if (effectiveType == TaskType.FILE_UPLOAD) {
            throw new IllegalArgumentException("FILE_UPLOAD task type is not supported");
        }
        boolean hasNewFlag = request.flag() != null && !request.flag().isBlank();
        boolean hasExistingFlag = task.getFlag() != null && !task.getFlag().isBlank();
        if (effectiveType == TaskType.FLAG && !hasNewFlag && !hasExistingFlag) {
            throw new IllegalArgumentException("Flag is required for FLAG tasks");
        }

        String normalizedTaskCode = normalizeOptional(request.taskCode());
        if (normalizedTaskCode != null) {
            ctfTaskRepository.findByTaskCodeIgnoreCase(normalizedTaskCode).ifPresent(existing -> {
                if (!existing.getId().equals(id)) {
                    throw new IllegalArgumentException("Task with this task_id already exists: " + normalizedTaskCode);
                }
            });
        }

        task.setTitle(request.title());
        task.setDescription(request.description());
        task.setCategory(request.category());
        task.setDifficulty(request.difficulty());
        task.setBaseScore(request.baseScore());
        task.setMaxScore(request.maxScore() != null && request.maxScore() > 0 ? request.maxScore() : request.baseScore());
        if (request.isFirstBloodOnly() != null) {
            task.setFirstBloodOnly(request.isFirstBloodOnly());
        }
        task.setTaskType(effectiveType);
        if (hasNewFlag) {
            task.setFlag(hashFlagForStorage(request.flag()));
        } else if (effectiveType == TaskType.FLAG) {
            task.setFlag(hashFlagForStorage(task.getFlag()));
        }
        if (request.attachments() != null) {
            Map<String, Object> att = new HashMap<>();
            att.put("files", new ArrayList<>(request.attachments()));
            task.setAttachments(att);
        }
        if (request.taskCode() != null) {
            task.setTaskCode(normalizedTaskCode);
        }
        if (request.bankId() != null) {
            task.setBankId(normalizeBankId(request.bankId()));
        }
        if (request.pool() != null) {
            task.setPool(normalizePool(request.pool()));
        }
        if (request.wave() != null) {
            task.setWave(request.wave());
        }
        if (request.solutionInternal() != null) {
            task.setSolutionInternal(normalizeOptional(request.solutionInternal()));
        }

        CtfTask updatedTask = ctfTaskRepository.save(task);
        if (request.materialIds() != null) {
            syncTaskMaterials(updatedTask.getId(), request.materialIds());
        }
        return enrichWithAttachedMaterials(ctfTaskMapper.mapping(updatedTask));
    }

    @Transactional(readOnly = true)
    public String getTaskFlag(UUID id) {
        CtfTask task = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));
        String stored = task.getFlag();
        if (flagHashService != null && flagHashService.isHashed(stored)) {
            return "";
        }
        return stored;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getTaskAdminSecrets(UUID id) {
        CtfTask task = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));
        String stored = task.getFlag();
        boolean hashed = flagHashService != null && flagHashService.isHashed(stored);
        Map<String, Object> secrets = new HashMap<>();
        secrets.put("flag", hashed ? "" : (stored != null ? stored : ""));
        secrets.put("flagHashed", hashed);
        secrets.put("solutionInternal", task.getSolutionInternal() != null ? task.getSolutionInternal() : "");
        return secrets;
    }

    private String hashFlagForStorage(String rawFlag) {
        if (rawFlag == null || rawFlag.isBlank()) {
            return "";
        }
        if (flagHashService == null) {
            return rawFlag;
        }
        return flagHashService.hashIfNeeded(rawFlag);
    }

    @Transactional
    public void deleteTask(UUID id) {
        ctfTaskRepository.deleteById(id);
    }

    private boolean shouldFilterForStudent() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return false;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getRole() != Role.ADMIN && u.getRole() != Role.INSTRUCTOR;
        }
        boolean isStaff = auth.getAuthorities().stream().anyMatch(a -> {
            String r = a.getAuthority();
            return "ROLE_ADMIN".equals(r) || "ADMIN".equals(r)
                    || "ROLE_INSTRUCTOR".equals(r) || "INSTRUCTOR".equals(r)
                    || "ROLE_TEACHER".equals(r) || "TEACHER".equals(r);
        });
        return !isStaff;
    }

    private Student resolveCurrentEligibleStudent() {
        if (studentRepository == null) {
            return null;
        }
        UUID userId = resolveCurrentUserId();
        if (userId == null) {
            return null;
        }
        return studentRepository.findByUserId(userId)
                .filter(s -> s.getStatus() == StudentStatus.ACTIVE || s.getStatus() == StudentStatus.OUT_OF_RATING)
                .orElse(null);
    }

    private UUID resolveCurrentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return null;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getId();
        }
        if (userRepository != null && auth.getName() != null) {
            return userRepository.findByUsername(auth.getName())
                    .or(() -> userRepository.findByEmail(auth.getName()))
                    .map(User::getId)
                    .orElse(null);
        }
        return null;
    }

    private Set<UUID> getStudentAccessibleTaskIds() {
        Student student = resolveCurrentEligibleStudent();
        if (student == null) {
            return Collections.emptySet();
        }
        AudienceScope.StudentAudience audience = AudienceScope.resolveFromStudent(student, null);

        Set<UUID> allowed = new HashSet<>();
        Instant now = Instant.now();
        if (competitionRepository != null) {
            List<Competition> activeComps = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
            if (activeComps.isEmpty()) {
                activeComps = competitionRepository.findAll().stream()
                        .filter(c -> c.getStatus() == CompetitionStatus.ACTIVE)
                        .toList();
            }
            List<Competition> visibleActiveComps = activeComps.stream()
                    .filter(Objects::nonNull)
                    .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, audience))
                    .toList();
            Map<UUID, CompetitionAccessStatus> accessByCompId =
                    evaluateCompetitionAccess(visibleActiveComps, student, audience);
            for (Competition comp : visibleActiveComps) {
                if (!accessByCompId.getOrDefault(comp.getId(), CompetitionAccessStatus.UNLOCKED).unlocked()) {
                    continue;
                }
                boolean startsOk = comp.getStartDate() == null || !now.isBefore(comp.getStartDate());
                boolean endsOk = comp.getEndDate() == null || !now.isAfter(comp.getEndDate());
                if (startsOk && endsOk && comp.getTasks() != null) {
                    comp.getTasks().forEach(t -> {
                        if (t != null && t.getId() != null && !"RESERVE".equalsIgnoreCase(t.getPool())) {
                            allowed.add(t.getId());
                        }
                    });
                }
            }
        }
        if (testRepository != null && quizAttemptRepository != null) {
            List<QuizAttempt> activeStudentAttempts = quizAttemptRepository.findAllByStudentId(student.getId()).stream()
                    .filter(a -> a != null && a.getStatus() == QuizAttemptStatus.IN_PROGRESS && a.getQuizId() != null)
                    .toList();
            if (!activeStudentAttempts.isEmpty()) {
                Map<UUID, List<QuizAttempt>> attemptsByQuizId = activeStudentAttempts.stream()
                        .collect(Collectors.groupingBy(QuizAttempt::getQuizId));

                List<Test> publishedTests = testRepository.findAllByStatus(TestStatus.PUBLISHED);
                if (publishedTests.isEmpty()) {
                    publishedTests = testRepository.findAll().stream()
                            .filter(t -> t.getStatus() == TestStatus.PUBLISHED)
                            .toList();
                }
                for (Test test : publishedTests) {
                    if (test.getId() == null || test.getTasks() == null || test.getTasks().isEmpty()) {
                        continue;
                    }
                    if (!AudienceScope.isTestVisibleToStudent(test, audience)) {
                        continue;
                    }
                    List<QuizAttempt> attemptsForTest = attemptsByQuizId.get(test.getId());
                    if (attemptsForTest == null || attemptsForTest.isEmpty()) {
                        continue;
                    }
                    boolean hasActiveNonExpired = attemptsForTest.stream()
                            .anyMatch(a -> !QuizService.isAttemptExpired(test, a, now, 0L));
                    if (hasActiveNonExpired) {
                        test.getTasks().forEach(t -> {
                            if (t != null && t.getId() != null && !"RESERVE".equalsIgnoreCase(t.getPool())) {
                                allowed.add(t.getId());
                            }
                        });
                    }
                }
            }
        }
        return allowed;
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

    private String normalizeOptional(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String normalizeBankId(String value) {
        String normalized = normalizeOptional(value);
        return normalized != null ? normalized.toUpperCase(Locale.ROOT) : "GLOBAL";
    }

    private String normalizePool(String value) {
        String normalized = normalizeOptional(value);
        if (normalized == null) {
            return "MAIN";
        }
        return normalized.toUpperCase(Locale.ROOT);
    }

    @Transactional
    public BulkActionResponse bulkAction(TaskBulkActionRequest request) {
        if (request == null || request.ids() == null || request.ids().isEmpty()) {
            throw new IllegalArgumentException("Список идентификаторов заданий не может быть пустым");
        }
        if (request.ids().size() > BulkActionResponse.MAX_BATCH_SIZE) {
            throw new IllegalArgumentException("Максимум 200 заданий за одну операцию");
        }
        if (request.action() == null) {
            throw new IllegalArgumentException("Действие обязательно");
        }
        if (request.action() == TaskBulkActionRequest.Action.UPDATE_META) {
            boolean hasPool = normalizeOptional(request.pool()) != null;
            boolean hasBank = normalizeOptional(request.bank()) != null;
            boolean hasWave = request.wave() != null;
            boolean hasCategory = normalizeOptional(request.category()) != null;
            if (!hasPool && !hasBank && !hasWave && !hasCategory) {
                throw new IllegalArgumentException("Укажите хотя бы одно поле для обновления");
            }
            if (hasWave && request.wave() < 1) {
                throw new IllegalArgumentException("Волна должна быть не меньше 1");
            }
        }

        int updatedCount = 0;
        int skippedCount = 0;
        List<String> errors = new ArrayList<>();
        Set<UUID> seen = new java.util.LinkedHashSet<>();

        for (UUID id : request.ids()) {
            if (id == null) {
                skippedCount++;
                errors.add("Пустой идентификатор задания пропущен");
                continue;
            }
            if (!seen.add(id)) {
                continue;
            }
            java.util.Optional<CtfTask> taskOpt = ctfTaskRepository.findById(id);
            if (taskOpt.isEmpty()) {
                skippedCount++;
                errors.add("Задание не найдено: " + id);
                continue;
            }
            CtfTask task = taskOpt.get();
            switch (request.action()) {
                case PUBLISH -> {
                    task.setPool("MAIN");
                    ctfTaskRepository.save(task);
                    updatedCount++;
                }
                case UNPUBLISH -> {
                    task.setPool("RESERVE");
                    ctfTaskRepository.save(task);
                    updatedCount++;
                }
                case DELETE -> {
                    ctfTaskRepository.delete(task);
                    updatedCount++;
                }
                case UPDATE_META -> {
                    String pool = normalizeOptional(request.pool());
                    String bank = normalizeOptional(request.bank());
                    String category = normalizeOptional(request.category());
                    if (pool != null) {
                        task.setPool(normalizePool(pool));
                    }
                    if (bank != null) {
                        task.setBankId(normalizeBankId(bank));
                    }
                    if (request.wave() != null) {
                        task.setWave(request.wave());
                    }
                    if (category != null) {
                        task.setCategory(category);
                    }
                    ctfTaskRepository.save(task);
                    updatedCount++;
                }
            }
        }

        return new BulkActionResponse(updatedCount, skippedCount, errors);
    }

    @Transactional
    public CtfTaskResponse cloneTask(UUID id) {
        CtfTask source = ctfTaskRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));

        CtfTask copy = new CtfTask();
        copy.setTitle(appendTaskCopySuffix(source.getTitle(), 255));
        copy.setDescription(source.getDescription());
        copy.setCategory(source.getCategory());
        copy.setDifficulty(source.getDifficulty());
        copy.setBaseScore(source.getBaseScore() != null ? source.getBaseScore() : 100);
        copy.setMaxScore(source.getMaxScore() != null && source.getMaxScore() > 0 ? source.getMaxScore() : copy.getBaseScore());
        copy.setFirstBloodOnly(source.isFirstBloodOnly());
        copy.setTaskType(source.getTaskType() != null ? source.getTaskType() : TaskType.FLAG);
        // Preserve stored flag hash/value intact without double-hashing
        copy.setFlag(source.getFlag() != null ? source.getFlag() : "");
        if (source.getAttachments() != null && !source.getAttachments().isEmpty()) {
            Map<String, Object> copiedAttachments = new HashMap<>(source.getAttachments());
            Object filesObj = source.getAttachments().get("files");
            if (filesObj instanceof List<?> list) {
                copiedAttachments.put("files", new ArrayList<>(list));
            }
            copy.setAttachments(copiedAttachments);
        } else {
            copy.setAttachments(new HashMap<>());
        }
        // Avoid unique task_code collision and default to RESERVE (hidden from students)
        copy.setTaskCode(null);
        copy.setBankId(source.getBankId() != null && !source.getBankId().isBlank() ? source.getBankId() : "GLOBAL");
        copy.setPool("RESERVE");
        copy.setWave(source.getWave());
        copy.setSolutionInternal(source.getSolutionInternal());

        CtfTask saved = ctfTaskRepository.save(copy);
        if (ctfTaskMaterialRepository != null) {
            List<CtfTaskMaterial> sourceLinks =
                    ctfTaskMaterialRepository.findByTaskIdWithMaterialOrderBySortOrderAsc(source.getId());
            if (sourceLinks != null && !sourceLinks.isEmpty()) {
                int idx = 0;
                for (CtfTaskMaterial link : sourceLinks) {
                    if (link != null && link.getMaterialId() != null) {
                        CtfTaskMaterial clonedLink = new CtfTaskMaterial();
                        clonedLink.setTaskId(saved.getId());
                        clonedLink.setMaterialId(link.getMaterialId());
                        clonedLink.setSortOrder(idx++);
                        ctfTaskMaterialRepository.save(clonedLink);
                    }
                }
            }
        }
        return enrichWithAttachedMaterials(ctfTaskMapper.mapping(saved));
    }

    @Transactional(readOnly = true)
    public TaskMaterialContentResponse getAttachedMaterialContent(UUID taskId, UUID materialId, UUID competitionId) {
        CtfTask task = ctfTaskRepository.findById(taskId)
                .orElseThrow(() -> new IllegalArgumentException("Task not found"));

        if (shouldFilterForStudent()) {
            if (competitionId != null) {
                resolveRequestedActiveCompetitionForTask(task, competitionId);
            } else if (!getStudentAccessibleTaskIds().contains(task.getId())) {
                throw new AccessDeniedException("Task is not available");
            }
        }

        if (ctfTaskMaterialRepository == null || fileStorageService == null) {
            throw new NoSuchElementException("Material is not attached to this task");
        }

        CtfTaskMaterial link = ctfTaskMaterialRepository.findByTaskIdAndMaterialIdWithMaterial(taskId, materialId)
                .orElseThrow(() -> new NoSuchElementException("Material is not attached to this task"));

        CourseMaterial material = link.getMaterial();
        if (material == null) {
            throw new NoSuchElementException("Material not found");
        }
        if (!"MARKDOWN".equals(FileStorageService.resolvePreviewType(material.getOriginalFilename()))) {
            throw new IllegalArgumentException("К заданию можно прикрепить только Markdown-материалы (.md)");
        }

        Path filePath = fileStorageService.resolveMaterialFile(material.getStoredPath());
        if (!Files.exists(filePath)) {
            throw new NoSuchElementException("Material file not found on disk");
        }

        try {
            String content = Files.readString(filePath, StandardCharsets.UTF_8);
            return new TaskMaterialContentResponse(
                    material.getId(),
                    material.getTitle(),
                    material.getCategory(),
                    material.getOriginalFilename(),
                    material.getFileSize(),
                    content
            );
        } catch (IOException ex) {
            throw new RuntimeException("Could not read material file", ex);
        }
    }

    private void syncTaskMaterials(UUID taskId, List<UUID> materialIds) {
        if (materialIds == null || ctfTaskMaterialRepository == null || courseMaterialRepository == null) {
            return;
        }
        Set<UUID> uniqueIds = new LinkedHashSet<>();
        for (UUID materialId : materialIds) {
            if (materialId != null) {
                uniqueIds.add(materialId);
            }
        }
        List<CourseMaterial> validated = new ArrayList<>(uniqueIds.size());
        for (UUID materialId : uniqueIds) {
            CourseMaterial material = courseMaterialRepository.findById(materialId)
                    .orElseThrow(() -> new IllegalArgumentException("Материал не найден: " + materialId));
            if (!"MARKDOWN".equals(FileStorageService.resolvePreviewType(material.getOriginalFilename()))) {
                throw new IllegalArgumentException("К заданию можно прикрепить только Markdown-материалы (.md)");
            }
            validated.add(material);
        }

        ctfTaskMaterialRepository.deleteByTaskId(taskId);
        ctfTaskMaterialRepository.flush();

        int sortOrder = 0;
        for (CourseMaterial material : validated) {
            CtfTaskMaterial link = new CtfTaskMaterial();
            link.setTaskId(taskId);
            link.setMaterialId(material.getId());
            link.setSortOrder(sortOrder++);
            ctfTaskMaterialRepository.save(link);
        }
    }

    private CtfTaskResponse enrichWithAttachedMaterials(CtfTaskResponse response) {
        if (response == null || response.id() == null || ctfTaskMaterialRepository == null) {
            return response;
        }
        List<CtfTaskResponse> enriched = enrichWithAttachedMaterials(List.of(response));
        return enriched.isEmpty() ? response : enriched.get(0);
    }

    private List<CtfTaskResponse> enrichWithAttachedMaterials(List<CtfTaskResponse> responses) {
        if (responses == null || responses.isEmpty() || ctfTaskMaterialRepository == null) {
            return responses;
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
        List<CtfTaskMaterial> links =
                ctfTaskMaterialRepository.findByTaskIdInWithMaterialOrderBySortOrderAsc(taskIds);
        if (links == null || links.isEmpty()) {
            return responses;
        }
        Map<UUID, List<TaskAttachedMaterialDto>> byTaskId = new HashMap<>();
        for (CtfTaskMaterial link : links) {
            if (link == null || link.getTaskId() == null || link.getMaterial() == null) {
                continue;
            }
            CourseMaterial material = link.getMaterial();
            byTaskId.computeIfAbsent(link.getTaskId(), ignored -> new ArrayList<>())
                    .add(new TaskAttachedMaterialDto(
                            material.getId(),
                            material.getTitle(),
                            material.getCategory(),
                            material.getOriginalFilename(),
                            material.getFileSize()
                    ));
        }
        return responses.stream()
                .map(r -> r == null || r.id() == null
                        ? r
                        : r.withAttachedMaterials(byTaskId.getOrDefault(r.id(), Collections.emptyList())))
                .toList();
    }

    private static String appendTaskCopySuffix(String title, int maxLength) {
        String suffix = " (копия)";
        String base = title != null ? title.trim() : "";
        if (base.length() + suffix.length() <= maxLength) {
            return base + suffix;
        }
        return base.substring(0, Math.max(0, maxLength - suffix.length())).trim() + suffix;
    }
}
