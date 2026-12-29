package com.arcx.ctfplatform.academic.controller;

import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.audit.controller.AuditLogController.AuditLogDto;
import com.arcx.ctfplatform.audit.service.AuditLogQueryService;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.repository.UserRepository;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/dashboard")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
public class AdminDashboardController {

    private final StudentRepository studentRepository;
    private final CtfTaskRepository ctfTaskRepository;
    private final AttemptRepository attemptRepository;
    private final CompetitionRepository competitionRepository;
    private final TestRepository testRepository;
    private final PromoCodeRepository promoCodeRepository;
    private final UserRepository userRepository;
    private final AuditLogQueryService auditLogQueryService;
    private final QuizAttemptRepository quizAttemptRepository;
    private final StudentLabRepository studentLabRepository;
    private final StudentBindingRequestRepository bindingRequestRepository;

    public AdminDashboardController(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            TestRepository testRepository,
            PromoCodeRepository promoCodeRepository,
            UserRepository userRepository,
            AuditLogQueryService auditLogQueryService
    ) {
        this(studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                testRepository, promoCodeRepository, userRepository, auditLogQueryService, null, null, null);
    }

    public AdminDashboardController(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            TestRepository testRepository,
            PromoCodeRepository promoCodeRepository,
            UserRepository userRepository,
            AuditLogQueryService auditLogQueryService,
            QuizAttemptRepository quizAttemptRepository,
            StudentLabRepository studentLabRepository
    ) {
        this(studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                testRepository, promoCodeRepository, userRepository, auditLogQueryService,
                quizAttemptRepository, studentLabRepository, null);
    }

    @Autowired
    public AdminDashboardController(
            StudentRepository studentRepository,
            CtfTaskRepository ctfTaskRepository,
            AttemptRepository attemptRepository,
            CompetitionRepository competitionRepository,
            TestRepository testRepository,
            PromoCodeRepository promoCodeRepository,
            UserRepository userRepository,
            AuditLogQueryService auditLogQueryService,
            @Autowired(required = false) QuizAttemptRepository quizAttemptRepository,
            @Autowired(required = false) StudentLabRepository studentLabRepository,
            @Autowired(required = false) StudentBindingRequestRepository bindingRequestRepository
    ) {
        this.studentRepository = studentRepository;
        this.ctfTaskRepository = ctfTaskRepository;
        this.attemptRepository = attemptRepository;
        this.competitionRepository = competitionRepository;
        this.testRepository = testRepository;
        this.promoCodeRepository = promoCodeRepository;
        this.userRepository = userRepository;
        this.auditLogQueryService = auditLogQueryService;
        this.quizAttemptRepository = quizAttemptRepository;
        this.studentLabRepository = studentLabRepository;
        this.bindingRequestRepository = bindingRequestRepository;
    }

    public record DashboardResponse(
            long registeredStudents,
            long publishedChallenges,
            long solvedChallenges,
            long attemptsCount,
            long activeCompetitionsCount,
            long publishedTasksCount,
            long publishedTestsCount,
            long activePromoCodesCount,
            long totalUsersCount,
            List<AuditLogDto> recentAuditLogs,
            long pendingBindingsCount,
            long pendingQuizReviewsCount,
            long pendingLabsCount
    ) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<DashboardResponse> getDashboard() {
        long registeredStudents = studentRepository.count();
        List<Competition> activeCompetitions = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
        List<Test> publishedTests = testRepository.findAllByStatus(TestStatus.PUBLISHED);
        Set<UUID> publishedChallengeIds = new HashSet<>();
        for (Competition comp : activeCompetitions) {
            if (comp.getTasks() != null) {
                for (CtfTask task : comp.getTasks()) {
                    if (task != null && task.getId() != null && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                        publishedChallengeIds.add(task.getId());
                    }
                }
            }
        }
        for (Test test : publishedTests) {
            if (test.getTasks() != null) {
                for (CtfTask task : test.getTasks()) {
                    if (task != null && task.getId() != null && !"RESERVE".equalsIgnoreCase(task.getPool())) {
                        publishedChallengeIds.add(task.getId());
                    }
                }
            }
        }
        long publishedChallenges = publishedChallengeIds.size();
        long attemptsCount = attemptRepository.count();
        long solvedChallenges = attemptRepository.countDistinctSolvedTasks();
        long activeCompetitionsCount = activeCompetitions.size();
        long publishedTestsCount = publishedTests.size();
        java.time.Instant now = java.time.Instant.now();
        long activePromoCodesCount = promoCodeRepository.countActive(now);
        long totalUsersCount = userRepository.count();
        List<AuditLogDto> recentAuditLogs = auditLogQueryService.getRecent(5);
        long pendingBindingsCount = bindingRequestRepository != null
                ? bindingRequestRepository.countByStatus(StudentBindingRequestStatus.PENDING)
                : studentRepository.countByStatus(StudentStatus.PENDING_BINDING_VERIFICATION);
        long pendingQuizReviewsCount = quizAttemptRepository != null
                ? quizAttemptRepository.countByStatus(QuizAttemptStatus.PENDING_REVIEW)
                : 0L;
        long pendingLabsCount = studentLabRepository != null
                ? studentLabRepository.countPendingConfirmation()
                : 0L;

        return ResponseEntity.ok(new DashboardResponse(
                registeredStudents,
                publishedChallenges,
                solvedChallenges,
                attemptsCount,
                activeCompetitionsCount,
                publishedChallenges,
                publishedTestsCount,
                activePromoCodesCount,
                totalUsersCount,
                recentAuditLogs,
                pendingBindingsCount,
                pendingQuizReviewsCount,
                pendingLabsCount
        ));
    }
}
