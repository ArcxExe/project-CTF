package com.arcx.ctfplatform.academic.controller;

import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.audit.service.AuditLogQueryService;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminDashboardControllerTest {

    @Mock private StudentRepository studentRepository;
    @Mock private CtfTaskRepository ctfTaskRepository;
    @Mock private AttemptRepository attemptRepository;
    @Mock private CompetitionRepository competitionRepository;
    @Mock private TestRepository testRepository;
    @Mock private PromoCodeRepository promoCodeRepository;
    @Mock private UserRepository userRepository;
    @Mock private AuditLogQueryService auditLogQueryService;
    @Mock private QuizAttemptRepository quizAttemptRepository;
    @Mock private StudentLabRepository studentLabRepository;
    @Mock private StudentBindingRequestRepository bindingRequestRepository;

    @Test
    @DisplayName("Issue #34: publishedChallenges counts only unique non-RESERVE tasks in ACTIVE competitions or PUBLISHED tests")
    void countsOnlyPublishedNonReserveLinkedTasks() {
        AdminDashboardController controller = new AdminDashboardController(
                studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                testRepository, promoCodeRepository, userRepository, auditLogQueryService,
                quizAttemptRepository, studentLabRepository, bindingRequestRepository
        );

        CtfTask mainInBoth = new CtfTask();
        mainInBoth.setId(UUID.randomUUID());
        mainInBoth.setPool("MAIN");

        CtfTask mainInTest = new CtfTask();
        mainInTest.setId(UUID.randomUUID());
        mainInTest.setPool("MAIN");

        CtfTask reserveTask = new CtfTask();
        reserveTask.setId(UUID.randomUUID());
        reserveTask.setPool("RESERVE");

        Competition activeComp = Competition.builder()
                .id(UUID.randomUUID())
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(Set.of(mainInBoth, reserveTask)))
                .build();

        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID())
                .status(TestStatus.PUBLISHED)
                .tasks(List.of(mainInBoth, mainInTest))
                .build();

        when(studentRepository.count()).thenReturn(10L);
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(activeComp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(attemptRepository.count()).thenReturn(0L);
        when(attemptRepository.countDistinctSolvedTasks()).thenReturn(0L);
        when(promoCodeRepository.countActive(any())).thenReturn(0L);
        when(userRepository.count()).thenReturn(12L);
        when(auditLogQueryService.getRecent(5)).thenReturn(List.of());
        when(bindingRequestRepository.countByStatus(StudentBindingRequestStatus.PENDING)).thenReturn(3L);
        when(quizAttemptRepository.countByStatus(QuizAttemptStatus.PENDING_REVIEW)).thenReturn(4L);
        when(studentLabRepository.countPendingConfirmation()).thenReturn(7L);

        ResponseEntity<AdminDashboardController.DashboardResponse> resp = controller.getDashboard();

        assertThat(resp.getBody()).isNotNull();
        assertThat(resp.getBody().publishedChallenges()).isEqualTo(2L);
        assertThat(resp.getBody().publishedTasksCount()).isEqualTo(2L);
        assertThat(resp.getBody().pendingBindingsCount()).isEqualTo(3L);
        assertThat(resp.getBody().pendingQuizReviewsCount()).isEqualTo(4L);
        assertThat(resp.getBody().pendingLabsCount()).isEqualTo(7L);
        verify(auditLogQueryService).getRecent(5);
        verify(studentRepository, never()).countByStatus(StudentStatus.PENDING_BINDING_VERIFICATION);
    }

    @Test
    @DisplayName("Falls back to students.status count when StudentBindingRequestRepository is absent")
    void fallsBackToStudentStatusWhenBindingRequestRepositoryMissing() {
        AdminDashboardController controller = new AdminDashboardController(
                studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                testRepository, promoCodeRepository, userRepository, auditLogQueryService,
                quizAttemptRepository, studentLabRepository
        );

        when(studentRepository.count()).thenReturn(10L);
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of());
        when(attemptRepository.count()).thenReturn(0L);
        when(attemptRepository.countDistinctSolvedTasks()).thenReturn(0L);
        when(promoCodeRepository.countActive(any())).thenReturn(0L);
        when(userRepository.count()).thenReturn(12L);
        when(auditLogQueryService.getRecent(5)).thenReturn(List.of());
        when(studentRepository.countByStatus(StudentStatus.PENDING_BINDING_VERIFICATION)).thenReturn(2L);
        when(quizAttemptRepository.countByStatus(QuizAttemptStatus.PENDING_REVIEW)).thenReturn(0L);
        when(studentLabRepository.countPendingConfirmation()).thenReturn(0L);

        ResponseEntity<AdminDashboardController.DashboardResponse> resp = controller.getDashboard();

        assertThat(resp.getBody()).isNotNull();
        assertThat(resp.getBody().pendingBindingsCount()).isEqualTo(2L);
    }

    @Test
    @DisplayName("Uses lightweight count queries instead of findAll() for attempts and promo codes")
    void usesCountQueriesWithoutFindAll() {
        AdminDashboardController controller = new AdminDashboardController(
                studentRepository, ctfTaskRepository, attemptRepository, competitionRepository,
                testRepository, promoCodeRepository, userRepository, auditLogQueryService,
                quizAttemptRepository, studentLabRepository, bindingRequestRepository
        );

        when(studentRepository.count()).thenReturn(25L);
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of());
        when(attemptRepository.count()).thenReturn(142L);
        when(attemptRepository.countDistinctSolvedTasks()).thenReturn(19L);
        when(promoCodeRepository.countActive(any())).thenReturn(5L);
        when(userRepository.count()).thenReturn(28L);
        when(auditLogQueryService.getRecent(5)).thenReturn(List.of());
        when(bindingRequestRepository.countByStatus(StudentBindingRequestStatus.PENDING)).thenReturn(1L);
        when(quizAttemptRepository.countByStatus(QuizAttemptStatus.PENDING_REVIEW)).thenReturn(2L);
        when(studentLabRepository.countPendingConfirmation()).thenReturn(3L);

        ResponseEntity<AdminDashboardController.DashboardResponse> resp = controller.getDashboard();

        assertThat(resp.getBody()).isNotNull();
        assertThat(resp.getBody().attemptsCount()).isEqualTo(142L);
        assertThat(resp.getBody().solvedChallenges()).isEqualTo(19L);
        assertThat(resp.getBody().activePromoCodesCount()).isEqualTo(5L);
        verify(attemptRepository, never()).findAll();
        verify(promoCodeRepository, never()).findAll();
    }
}
