package com.arcx.ctfplatform.academic.service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.academic.dto.AdminStudentAttemptDto;
import com.arcx.ctfplatform.academic.dto.StudentBulkActionRequest;
import com.arcx.ctfplatform.academic.dto.StudentCreateRequest;
import com.arcx.ctfplatform.academic.dto.StudentResponse;
import com.arcx.ctfplatform.academic.dto.StudentUpdateRequest;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequest;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;

@Service
public class StudentService {
    @Autowired(required = false)
    @Lazy
    private com.arcx.ctfplatform.poker.PokerService poker;

    private static final UUID DEMO_STUDENT_USER_ID = UUID.fromString("00000000-0000-0000-0000-000000000002");

    private final StudentRepository studentRepository;
    private final AcademicGroupRepository groupRepository;
    private final UserRepository userRepository;
    private final IMapping<Student, StudentResponse> studentMapper;
    private PromoCodeRepository promoCodeRepository;
    private PromoCodeClaimRepository promoCodeClaimRepository;
    private AuditService auditService;
    private LeaderboardService leaderboardService;
    private StudentBindingRequestRepository bindingRequestRepository;
    private final boolean demoAccountsEnabled;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    @Autowired(required = false)
    private AttemptRepository attemptRepository;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public void setAttemptRepository(AttemptRepository attemptRepository) {
        this.attemptRepository = attemptRepository;
    }

    public StudentService(
            StudentRepository studentRepository,
            AcademicGroupRepository groupRepository,
            UserRepository userRepository,
            IMapping<Student, StudentResponse> studentMapper
    ) {
        this(studentRepository, groupRepository, userRepository, studentMapper,
                null, null, null, null, null, false);
    }

    public StudentService(
            StudentRepository studentRepository,
            AcademicGroupRepository groupRepository,
            UserRepository userRepository,
            IMapping<Student, StudentResponse> studentMapper,
            PromoCodeRepository promoCodeRepository,
            PromoCodeClaimRepository promoCodeClaimRepository,
            AuditService auditService
    ) {
        this(studentRepository, groupRepository, userRepository, studentMapper,
                promoCodeRepository, promoCodeClaimRepository, auditService, null, null, false);
    }

    public StudentService(
            StudentRepository studentRepository,
            AcademicGroupRepository groupRepository,
            UserRepository userRepository,
            IMapping<Student, StudentResponse> studentMapper,
            PromoCodeRepository promoCodeRepository,
            PromoCodeClaimRepository promoCodeClaimRepository,
            AuditService auditService,
            LeaderboardService leaderboardService
    ) {
        this(studentRepository, groupRepository, userRepository, studentMapper,
                promoCodeRepository, promoCodeClaimRepository, auditService, leaderboardService, null, false);
    }

    @Autowired
    public StudentService(
            StudentRepository studentRepository,
            AcademicGroupRepository groupRepository,
            UserRepository userRepository,
            IMapping<Student, StudentResponse> studentMapper,
            @Autowired(required = false) PromoCodeRepository promoCodeRepository,
            @Autowired(required = false) PromoCodeClaimRepository promoCodeClaimRepository,
            @Autowired(required = false) AuditService auditService,
            @Autowired(required = false) @Lazy LeaderboardService leaderboardService,
            @Autowired(required = false) StudentBindingRequestRepository bindingRequestRepository,
            @Value("${app.demo-accounts.enabled:false}") boolean demoAccountsEnabled
    ) {
        this.studentRepository = studentRepository;
        this.groupRepository = groupRepository;
        this.userRepository = userRepository;
        this.studentMapper = studentMapper;
        this.promoCodeRepository = promoCodeRepository;
        this.promoCodeClaimRepository = promoCodeClaimRepository;
        this.auditService = auditService;
        this.leaderboardService = leaderboardService;
        this.bindingRequestRepository = bindingRequestRepository;
        this.demoAccountsEnabled = demoAccountsEnabled;
    }

    public void setBindingRequestRepository(StudentBindingRequestRepository bindingRequestRepository) {
        this.bindingRequestRepository = bindingRequestRepository;
    }

    @Transactional
    public StudentResponse createStudent(StudentCreateRequest request, User currentUser) {
        String normalizedCode = request.studentCode() != null ? request.studentCode().trim() : "";
        if (studentRepository.findByStudentCode(normalizedCode).isPresent()
                || studentRepository.findByStudentCodeIgnoreCase(normalizedCode).isPresent()) {
            throw new IllegalArgumentException("Student code already exists");
        }
        AcademicGroup group = null;
        if (request.groupId() != null) {
            group = groupRepository.findById(request.groupId())
                    .orElseThrow(() -> new IllegalArgumentException("Group not found"));
        }
        Student student = Student.builder()
                .firstName(request.firstName())
                .lastName(request.lastName())
                .middleName(request.middleName())
                .studentCode(normalizedCode)
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .createdBy(currentUser != null ? currentUser.getId() : null)
                .pairNumber(request.pairNumber())
                .build();
        Student saved = studentRepository.save(student);
        logAudit(currentUser, "STUDENT_CREATED", saved.getId().toString(), null,
                "Created student " + saved.getStudentCode());
        broadcastLeaderboardUpdate();
        return studentMapper.mapping(saved);
    }

    @Transactional(readOnly = true)
    public Page<StudentResponse> getStudents(String firstName, String lastName, String studentCode, Pageable pageable) {
        return getStudents(firstName, lastName, studentCode, null, null, null, null, pageable);
    }

    @Transactional(readOnly = true)
    public Page<StudentResponse> getStudents(
            String firstName,
            String lastName,
            String studentCode,
            String search,
            UUID groupId,
            UUID flowId,
            StudentStatus status,
            Pageable pageable
    ) {
        String normFirst = normalizeFilter(firstName);
        String normLast = normalizeFilter(lastName);
        String normCode = normalizeFilter(studentCode);
        String normSearch = normalizeFilter(search);
        Page<Student> students = studentRepository.findByFilters(
                normFirst,
                normLast,
                normCode,
                normSearch,
                groupId,
                flowId,
                status,
                pageable
        );
        return students.map(studentMapper::mapping);
    }

    private static String normalizeFilter(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static final int BURST_THRESHOLD = 4;
    private static final Duration BURST_WINDOW = Duration.ofSeconds(30);
    private static final int DEFAULT_ATTEMPTS_LIMIT = 200;
    private static final int MAX_ATTEMPTS_LIMIT = 500;
    private static final String SHARED_WRONG_FLAG_SIGNAL = "Совпадение неверного флага с другим студентом";

    @Transactional(readOnly = true)
    public List<AdminStudentAttemptDto> getStudentAttempts(
            UUID studentId,
            UUID taskId,
            Boolean isCorrect,
            Integer limit
    ) {
        studentRepository.findById(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        if (attemptRepository == null) {
            return List.of();
        }

        int safeLimit = limit == null ? DEFAULT_ATTEMPTS_LIMIT : Math.max(1, Math.min(limit, MAX_ATTEMPTS_LIMIT));
        List<Object[]> rows = attemptRepository.findAdminAttemptsByStudentId(
                studentId,
                taskId,
                isCorrect,
                PageRequest.of(0, safeLimit)
        );
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }

        // Collect incorrect attempts for anti-cheat signal computation
        record AttemptRow(
                UUID id,
                UUID taskId,
                String taskTitle,
                UUID competitionId,
                String competitionTitle,
                String submittedFlag,
                boolean isCorrect,
                Integer scoreAwarded,
                Instant submittedAt,
                String taskCategory
        ) {}

        List<AttemptRow> parsed = new ArrayList<>(rows.size());
        Map<UUID, List<AttemptRow>> wrongByTask = new HashMap<>();
        Set<UUID> wrongTaskIds = new HashSet<>();
        Set<String> wrongFlags = new HashSet<>();

        for (Object[] row : rows) {
            AttemptRow item = new AttemptRow(
                    (UUID) row[0],
                    (UUID) row[1],
                    (String) row[2],
                    (UUID) row[3],
                    (String) row[4],
                    (String) row[5],
                    Boolean.TRUE.equals(row[6]),
                    (Integer) row[7],
                    (Instant) row[8],
                    row.length > 9 ? (String) row[9] : null
            );
            parsed.add(item);
            if (!item.isCorrect()) {
                if (item.submittedAt() != null && item.taskId() != null) {
                    wrongByTask.computeIfAbsent(item.taskId(), ignored -> new ArrayList<>()).add(item);
                }
                if (item.taskId() != null && item.submittedFlag() != null && !item.submittedFlag().isBlank()) {
                    wrongTaskIds.add(item.taskId());
                    wrongFlags.add(item.submittedFlag());
                }
            }
        }

        // Signal 1: Burst (>= 4 incorrect attempts on the same task within 30s)
        Map<UUID, Integer> burstCountsByAttemptId = new HashMap<>();
        for (List<AttemptRow> taskAttempts : wrongByTask.values()) {
            if (taskAttempts.size() < BURST_THRESHOLD) {
                continue;
            }
            taskAttempts.sort(Comparator.comparing(AttemptRow::submittedAt));
            int left = 0;
            for (int right = 0; right < taskAttempts.size(); right++) {
                Instant rightTime = taskAttempts.get(right).submittedAt();
                while (Duration.between(taskAttempts.get(left).submittedAt(), rightTime).compareTo(BURST_WINDOW) > 0) {
                    left++;
                }
                int windowSize = right - left + 1;
                if (windowSize >= BURST_THRESHOLD) {
                    for (int i = left; i <= right; i++) {
                        UUID attemptId = taskAttempts.get(i).id();
                        burstCountsByAttemptId.merge(attemptId, windowSize, Math::max);
                    }
                }
            }
        }

        // Signal 2: Shared wrong flag with another student on the same task
        Set<String> sharedWrongKeys = new HashSet<>();
        if (!wrongTaskIds.isEmpty() && !wrongFlags.isEmpty()) {
            List<Object[]> shared = attemptRepository.findSharedWrongFlags(studentId, wrongTaskIds, wrongFlags);
            if (shared != null) {
                for (Object[] pair : shared) {
                    UUID tId = (UUID) pair[0];
                    String flag = (String) pair[1];
                    if (tId != null && flag != null) {
                        sharedWrongKeys.add(tId + "\0" + flag);
                    }
                }
            }
        }

        List<AdminStudentAttemptDto> result = new ArrayList<>(parsed.size());
        for (AttemptRow item : parsed) {
            List<String> signals = new ArrayList<>();
            if (!item.isCorrect()) {
                Integer burstCount = burstCountsByAttemptId.get(item.id());
                if (burstCount != null && burstCount >= BURST_THRESHOLD) {
                    signals.add("Частые попытки (" + burstCount + " за 30 с)");
                }
                if (item.taskId() != null && item.submittedFlag() != null
                        && sharedWrongKeys.contains(item.taskId() + "\0" + item.submittedFlag())) {
                    signals.add(SHARED_WRONG_FLAG_SIGNAL);
                }
            }
            result.add(new AdminStudentAttemptDto(
                    item.id(),
                    item.taskId(),
                    item.taskTitle(),
                    item.competitionId(),
                    item.competitionTitle(),
                    item.submittedFlag(),
                    item.isCorrect(),
                    item.scoreAwarded(),
                    item.submittedAt(),
                    signals,
                    item.taskCategory()
            ));
        }
        return result;
    }

    @Transactional
    public StudentResponse updateStatus(UUID id, StudentStatus status, User currentUser) {
        if (status == null) {
            throw new IllegalArgumentException("Student status is required");
        }
        if (status == StudentStatus.PENDING_BINDING_VERIFICATION) {
            throw new IllegalArgumentException("Cannot manually set status to PENDING_BINDING_VERIFICATION");
        }
        Student student = studentRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        String oldStatus = student.getStatus() != null ? student.getStatus().name() : null;
        student.setStatus(status);
        Student saved = studentRepository.save(student);
        syncLinkedUserStatus(saved, status);
        logAudit(currentUser, "STUDENT_STATUS_UPDATED", saved.getId().toString(), oldStatus,
                "Status updated to " + status);
        broadcastLeaderboardUpdate();
        return studentMapper.mapping(saved);
    }

    private void syncLinkedUserStatus(Student student, StudentStatus status) {
        UUID userId = student.getUserId();
        if (userId == null) {
            return;
        }
        userRepository.findById(userId).ifPresent(linkedUser -> {
            if (linkedUser.getRole() != Role.STUDENT) {
                return;
            }
            if (status == StudentStatus.BLOCKED && linkedUser.getStatus() != UserStatus.BLOCKED) {
                linkedUser.setStatus(UserStatus.BLOCKED);
                userRepository.save(linkedUser);
            } else if (status != StudentStatus.BLOCKED && linkedUser.getStatus() == UserStatus.BLOCKED) {
                linkedUser.setStatus(UserStatus.ACTIVE);
                userRepository.save(linkedUser);
            }
        });
    }

    @Transactional(readOnly = true)
    public Page<StudentResponse> getPendingBindings(Pageable pageable) {
        if (bindingRequestRepository != null) {
            return bindingRequestRepository
                    .findByStatusOrderByCreatedAtDesc(StudentBindingRequestStatus.PENDING, pageable)
                    .map(this::mapBindingRequestToStudentResponse);
        }
        return studentRepository.findByStatus(StudentStatus.PENDING_BINDING_VERIFICATION, pageable)
                .map(studentMapper::mapping);
    }

    @Transactional
    public void approveBinding(UUID id, User currentUser) {
        if (bindingRequestRepository != null) {
            Optional<StudentBindingRequest> reqOpt = resolveBindingRequest(id);
            if (reqOpt.isPresent()) {
                approveBindingRequest(reqOpt.get(), currentUser);
                return;
            }
        }

        Student student = studentRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (student.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION) {
            throw new IllegalStateException("Student is not pending binding verification");
        }
        if (student.getUserId() != null) {
            userRepository.findById(student.getUserId()).ifPresent(applicant -> {
                if (applicant.getStatus() == UserStatus.BLOCKED) {
                    applicant.setStatus(UserStatus.ACTIVE);
                    userRepository.save(applicant);
                }
            });
        }
        student.setStatus(StudentStatus.ACTIVE);
        studentRepository.save(student);
        publishBindingNotification(
                student.getUserId(),
                "Привязка аккаунта подтверждена",
                "Ваш профиль привязан к студенту " + student.getStudentCode()
        );
        logAudit(currentUser, "STUDENT_BINDING_APPROVED", student.getId().toString(), null,
                "Approved binding for student " + student.getStudentCode());
        broadcastLeaderboardUpdate();
    }

    private void approveBindingRequest(StudentBindingRequest req, User currentUser) {
        if (req.getStatus() != StudentBindingRequestStatus.PENDING) {
            throw new IllegalStateException("Student is not pending binding verification");
        }
        Student student = studentRepository.findByIdWithLock(req.getStudentId())
                .or(() -> studentRepository.findById(req.getStudentId()))
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        if (student.getUserId() != null) {
            throw new IllegalStateException("Student is already linked to a user account");
        }
        if (student.getStatus() == StudentStatus.BLOCKED || student.getStatus() == StudentStatus.DISQUALIFIED) {
            throw new IllegalStateException("Cannot approve binding for blocked or disqualified student");
        }

        User applicant = userRepository.findById(req.getUserId())
                .orElseThrow(() -> new IllegalStateException("Applicant user account not found"));

        if (applicant.getStatus() == UserStatus.BLOCKED) {
            applicant.setStatus(UserStatus.ACTIVE);
            userRepository.save(applicant);
        }

        student.setUserId(applicant.getId());
        if (student.getStatus() == null || student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
            student.setStatus(StudentStatus.ACTIVE);
        }
        studentRepository.save(student);

        bindingRequestRepository.delete(req);

        List<StudentBindingRequest> competing = bindingRequestRepository
                .findAllByStudentIdAndStatus(student.getId(), StudentBindingRequestStatus.PENDING);
        if (competing != null) {
            for (StudentBindingRequest other : competing) {
                if (!req.getId().equals(other.getId())) {
                    UUID otherUserId = other.getUserId();
                    bindingRequestRepository.delete(other);
                    deleteUnlinkedApplicantUserIfSafe(otherUserId);
                }
            }
        }

        logAudit(currentUser, "STUDENT_BINDING_APPROVED", student.getId().toString(), null,
                "Approved binding for student " + student.getStudentCode() + " -> user " + applicant.getUsername());
        publishBindingNotification(
                applicant.getId(),
                "Привязка аккаунта подтверждена",
                "Ваш профиль привязан к студенту " + student.getStudentCode()
        );
        broadcastLeaderboardUpdate();
    }

    @Transactional
    public void rejectBinding(UUID id, User currentUser) {
        if (bindingRequestRepository != null) {
            Optional<StudentBindingRequest> reqOpt = resolveBindingRequest(id);
            if (reqOpt.isPresent()) {
                rejectBindingRequest(reqOpt.get(), currentUser);
                return;
            }
        }

        Student student = studentRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (student.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION) {
            throw new IllegalStateException("Student is not pending binding verification");
        }

        UUID userId = student.getUserId();
        student.setUserId(null);
        student.setStatus(StudentStatus.ACTIVE);
        studentRepository.save(student);

        if (promoCodeClaimRepository != null) {
            promoCodeClaimRepository.deleteByStudentIdIn(List.of(student.getId()));
        }
        if (promoCodeRepository != null) {
            promoCodeRepository.recalculateUsedCounts();
        }

        deleteApplicantUserIfNotProtected(userId);
        publishBindingNotification(
                userId,
                "Заявка на привязку отклонена",
                "Заявка на привязку к студенту " + student.getStudentCode() + " отклонена"
        );
        logAudit(currentUser, "STUDENT_BINDING_REJECTED", student.getId().toString(), null,
                "Rejected binding for student " + student.getStudentCode());
        broadcastLeaderboardUpdate();
    }

    private void rejectBindingRequest(StudentBindingRequest req, User currentUser) {
        if (req.getStatus() != StudentBindingRequestStatus.PENDING) {
            throw new IllegalStateException("Student is not pending binding verification");
        }
        Student student = studentRepository.findById(req.getStudentId()).orElse(null);
        UUID applicantUserId = req.getUserId();

        bindingRequestRepository.delete(req);
        deleteUnlinkedApplicantUserIfSafe(applicantUserId);

        String targetId = student != null ? student.getId().toString() : req.getStudentId().toString();
        String codeLabel = student != null ? student.getStudentCode() : req.getStudentId().toString();
        publishBindingNotification(
                applicantUserId,
                "Заявка на привязку отклонена",
                "Заявка на привязку к студенту " + codeLabel + " отклонена"
        );
        logAudit(currentUser, "STUDENT_BINDING_REJECTED", targetId, null,
                "Rejected binding request for student " + codeLabel);
        broadcastLeaderboardUpdate();
    }

    private Optional<StudentBindingRequest> resolveBindingRequest(UUID id) {
        Optional<StudentBindingRequest> direct = bindingRequestRepository.findById(id);
        if (direct.isPresent()) {
            return direct;
        }
        List<StudentBindingRequest> byStudent = bindingRequestRepository
                .findAllByStudentIdAndStatus(id, StudentBindingRequestStatus.PENDING);
        if (byStudent != null && byStudent.size() == 1) {
            return Optional.of(byStudent.get(0));
        }
        if (byStudent != null && byStudent.size() > 1) {
            throw new IllegalStateException("Multiple pending binding requests exist for this student");
        }
        return Optional.empty();
    }

    private StudentResponse mapBindingRequestToStudentResponse(StudentBindingRequest req) {
        Student student = studentRepository.findById(req.getStudentId()).orElse(null);
        User applicant = userRepository.findById(req.getUserId()).orElse(null);

        UUID groupId = null;
        String groupName = null;
        UUID flowId = null;
        String flowName = null;
        if (student != null) {
            groupId = student.getGroupId();
            if (student.getAcademicGroup() != null) {
                groupId = student.getAcademicGroup().getId();
                groupName = student.getAcademicGroup().getName();
                if (student.getAcademicGroup().getAcademicFlow() != null) {
                    flowId = student.getAcademicGroup().getAcademicFlow().getId();
                    flowName = student.getAcademicGroup().getAcademicFlow().getName();
                }
            }
        }

        return new StudentResponse(
                req.getId(),
                student != null ? student.getFirstName() : "",
                student != null ? student.getLastName() : "",
                student != null ? student.getMiddleName() : null,
                student != null ? student.getFullName() : "",
                student != null ? student.getStudentCode() : "",
                req.getUserId(),
                applicant != null ? applicant.getUsername() : null,
                applicant != null ? applicant.getEmail() : null,
                groupId,
                groupName,
                flowId,
                flowName,
                StudentStatus.PENDING_BINDING_VERIFICATION,
                req.getCreatedAt(),
                req.getUpdatedAt(),
                student != null ? student.getCreatedBy() : null,
                student != null ? student.getPairNumber() : null,
                student != null ? student.getKt1() : 0.0,
                student != null ? student.getKt2() : 0.0,
                student != null ? student.getKt3() : 0.0,
                student != null ? student.getKt4() : 0.0,
                student != null ? student.getTokenInfo() : null,
                student != null ? student.getExamScore() : null
        );
    }

    @Transactional
    public StudentResponse updateStudent(UUID id, StudentUpdateRequest request, User currentUser) {
        Student student = studentRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        String normalizedCode = request.studentCode() != null ? request.studentCode().trim() : "";
        if (!student.getStudentCode().equalsIgnoreCase(normalizedCode)
                && (studentRepository.findByStudentCode(normalizedCode).isPresent()
                        || studentRepository.findByStudentCodeIgnoreCase(normalizedCode).isPresent())) {
            throw new IllegalArgumentException("Student code already exists");
        }

        AcademicGroup group = null;
        if (request.groupId() != null) {
            group = groupRepository.findById(request.groupId())
                    .orElseThrow(() -> new IllegalArgumentException("Group not found"));
        }

        student.setFirstName(request.firstName());
        student.setLastName(request.lastName());
        student.setMiddleName(request.middleName());
        student.setStudentCode(normalizedCode);
        student.setAcademicGroup(group);
        student.setPairNumber(request.pairNumber());

        Student saved = studentRepository.save(student);
        logAudit(currentUser, "STUDENT_UPDATED", saved.getId().toString(), null,
                "Updated student " + saved.getStudentCode());
        broadcastLeaderboardUpdate();
        return studentMapper.mapping(saved);
    }

    @Transactional
    public void deleteStudent(UUID id) {
        deleteStudent(id, null);
    }

    @Transactional
    public void deleteStudent(UUID id, User currentUser) {
        Student student = studentRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (poker != null) poker.reset(List.of(id));

        UUID studentId = student.getId();
        UUID userId = student.getUserId();

        if (bindingRequestRepository != null) {
            List<StudentBindingRequest> pendingRequests = bindingRequestRepository
                    .findAllByStudentIdAndStatus(studentId, StudentBindingRequestStatus.PENDING);
            bindingRequestRepository.deleteByStudentId(studentId);
            if (pendingRequests != null) {
                for (StudentBindingRequest req : pendingRequests) {
                    deleteUnlinkedApplicantUserIfSafe(req.getUserId());
                }
            }
        }

        // Clean up dependent tables first
        studentRepository.deleteStudentLabHistoryByStudentId(studentId);
        studentRepository.deleteLabScoreHistoryByStudentId(studentId);
        studentRepository.deleteStudentLabsByStudentId(studentId);
        studentRepository.deleteLabScoresByStudentId(studentId);
        studentRepository.deleteManualSubmissionsByStudentId(studentId);
        studentRepository.deleteQuizAttemptsByStudentId(studentId);
        studentRepository.deleteScoreAdjustmentsByStudentId(studentId);
        studentRepository.deleteHiddenStudentsByStudentIdIn(List.of(studentId));
        if (promoCodeClaimRepository != null) {
            promoCodeClaimRepository.deleteByStudentIdIn(List.of(studentId));
        }

        // Delete student
        studentRepository.delete(student);

        if (promoCodeRepository != null) {
            promoCodeRepository.recalculateUsedCounts();
        }

        // Delete user if exists (preserve demo/privileged accounts)
        if (userId != null && !isProtectedUserId(userId)) {
            userRepository.deleteById(userId);
        }

        logAudit(currentUser, "STUDENT_DELETED", studentId.toString(), student.getStudentCode(),
                "Deleted student " + student.getStudentCode());
        broadcastLeaderboardUpdate();
    }

    private void deleteUnlinkedApplicantUserIfSafe(UUID applicantUserId) {
        if (applicantUserId == null || DEMO_STUDENT_USER_ID.equals(applicantUserId)) {
            return;
        }
        if (studentRepository.findByUserId(applicantUserId).isPresent()) {
            return;
        }
        deleteApplicantUserIfNotProtected(applicantUserId);
    }

    private void deleteApplicantUserIfNotProtected(UUID userId) {
        if (userId != null && !DEMO_STUDENT_USER_ID.equals(userId)) {
            userRepository.findById(userId)
                    .filter(u -> !isProtectedUser(u))
                    .ifPresent(u -> userRepository.deleteById(userId));
        }
    }

    private boolean isProtectedUserId(UUID userId) {
        if (DEMO_STUDENT_USER_ID.equals(userId)) {
            return true;
        }
        return userRepository.findById(userId)
                .map(this::isProtectedUser)
                .orElse(false);
    }

    private boolean isProtectedUser(User user) {
        if (user.getRole() != Role.STUDENT) {
            return true;
        }
        if (DEMO_STUDENT_USER_ID.equals(user.getId())) {
            return true;
        }
        return demoAccountsEnabled
                && ("student@ctf.local".equalsIgnoreCase(user.getEmail())
                || "student".equalsIgnoreCase(user.getUsername()));
    }

    private void logAudit(User currentUser, String action, String targetId, String oldVal, String newVal) {
        if (auditService != null && currentUser != null) {
            auditService.logEvent(
                    currentUser.getId(),
                    currentUser.getUsername(),
                    currentUser.getRole() != null ? currentUser.getRole().name() : null,
                    action,
                    targetId,
                    oldVal,
                    newVal,
                    null
            );
        }
    }

    private void broadcastLeaderboardUpdate() {
        if (leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
    }

    private void publishBindingNotification(UUID userId, String title, String body) {
        if (eventPublisher == null || userId == null) {
            return;
        }
        try {
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    userId,
                    NotificationType.BINDING_STATUS,
                    title,
                    body,
                    "/participant/profile"
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt binding actions
        }
    }

    @Transactional
    public BulkActionResponse bulkAction(StudentBulkActionRequest request, User currentUser) {
        if (request == null || request.ids() == null || request.ids().isEmpty()) {
            throw new IllegalArgumentException("Список идентификаторов студентов не может быть пустым");
        }
        if (request.ids().size() > BulkActionResponse.MAX_BATCH_SIZE) {
            throw new IllegalArgumentException("Максимум 200 студентов за одну операцию");
        }
        if (request.action() == null) {
            throw new IllegalArgumentException("Действие обязательно");
        }

        AcademicGroup targetGroup = null;
        if (request.action() == StudentBulkActionRequest.Action.CHANGE_GROUP) {
            if (request.groupId() == null) {
                throw new IllegalArgumentException("Для перевода студентов необходимо выбрать группу");
            }
            targetGroup = groupRepository.findById(request.groupId())
                    .orElseThrow(() -> new IllegalArgumentException("Group not found"));
        }

        int updatedCount = 0;
        int skippedCount = 0;
        List<String> errors = new java.util.ArrayList<>();
        java.util.Set<UUID> seen = new java.util.LinkedHashSet<>();

        for (UUID id : request.ids()) {
            if (id == null) {
                skippedCount++;
                errors.add("Пустой идентификатор студента пропущен");
                continue;
            }
            if (!seen.add(id)) {
                continue;
            }
            if (request.action() == StudentBulkActionRequest.Action.APPROVE_BINDING) {
                try {
                    approveBinding(id, currentUser);
                    updatedCount++;
                } catch (IllegalArgumentException | IllegalStateException ex) {
                    skippedCount++;
                    errors.add(ex.getMessage());
                }
                continue;
            }
            if (request.action() == StudentBulkActionRequest.Action.REJECT_BINDING) {
                try {
                    rejectBinding(id, currentUser);
                    updatedCount++;
                } catch (IllegalArgumentException | IllegalStateException ex) {
                    skippedCount++;
                    errors.add(ex.getMessage());
                }
                continue;
            }
            Optional<Student> studentOpt = studentRepository.findById(id);
            if (studentOpt.isEmpty()) {
                skippedCount++;
                errors.add("Студент не найден: " + id);
                continue;
            }
            Student student = studentOpt.get();
            switch (request.action()) {
                case CHANGE_GROUP -> {
                    student.setAcademicGroup(targetGroup);
                    studentRepository.save(student);
                    updatedCount++;
                }
                case BLOCK -> {
                    if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                        skippedCount++;
                        errors.add("Нельзя заблокировать студента на этапе подтверждения привязки: " + student.getStudentCode());
                        continue;
                    }
                    if (student.getStatus() == StudentStatus.BLOCKED) {
                        skippedCount++;
                        continue;
                    }
                    student.setStatus(StudentStatus.BLOCKED);
                    Student saved = studentRepository.save(student);
                    syncLinkedUserStatus(saved, StudentStatus.BLOCKED);
                    updatedCount++;
                }
                case UNBLOCK -> {
                    if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                        skippedCount++;
                        errors.add("Нельзя разблокировать студента на этапе подтверждения привязки: " + student.getStudentCode());
                        continue;
                    }
                    if (student.getStatus() != StudentStatus.BLOCKED) {
                        skippedCount++;
                        continue;
                    }
                    student.setStatus(StudentStatus.ACTIVE);
                    Student saved = studentRepository.save(student);
                    syncLinkedUserStatus(saved, StudentStatus.ACTIVE);
                    updatedCount++;
                }
                case SET_OUT_OF_RATING -> {
                    if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                        skippedCount++;
                        errors.add("Нельзя перевести вне рейтинга студента на этапе подтверждения привязки: " + student.getStudentCode());
                        continue;
                    }
                    if (student.getStatus() == StudentStatus.OUT_OF_RATING) {
                        skippedCount++;
                        continue;
                    }
                    student.setStatus(StudentStatus.OUT_OF_RATING);
                    Student saved = studentRepository.save(student);
                    syncLinkedUserStatus(saved, StudentStatus.OUT_OF_RATING);
                    updatedCount++;
                }
                case DISQUALIFY -> {
                    if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                        skippedCount++;
                        errors.add("Нельзя дисквалифицировать студента на этапе подтверждения привязки: " + student.getStudentCode());
                        continue;
                    }
                    if (student.getStatus() == StudentStatus.DISQUALIFIED) {
                        skippedCount++;
                        continue;
                    }
                    student.setStatus(StudentStatus.DISQUALIFIED);
                    Student saved = studentRepository.save(student);
                    syncLinkedUserStatus(saved, StudentStatus.DISQUALIFIED);
                    updatedCount++;
                }
                case APPROVE_BINDING, REJECT_BINDING -> {
                    // Handled above before student lookup so binding request IDs are also supported
                }
            }
        }

        if (updatedCount > 0) {
            logAudit(currentUser, "STUDENT_BULK_" + request.action().name(), "BATCH:" + seen.size(),
                    null, String.format("updated=%d, skipped=%d%s", updatedCount, skippedCount,
                            targetGroup != null ? ", group=" + targetGroup.getName() : ""));
            broadcastLeaderboardUpdate();
        }
        return new BulkActionResponse(updatedCount, skippedCount, errors);
    }
}
