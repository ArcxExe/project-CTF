package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.gradebook.GradebookUpdateRequest;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.academic.service.StudentService;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.dto.CompetitionRequest;
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.competitions.service.CompetitionService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.modifiers.service.ScoreAdjustmentService;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.students.dto.lab.LabBulkCreditRequest;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;
import com.arcx.ctfplatform.tests.dto.QuizReviewUpdateRequest;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptAnswer;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.repository.QuizAttemptAnswerRepository;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.QuizReviewService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationTriggersTest {

    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private StudentRepository studentRepository;
    @Mock private UserRepository userRepository;
    @Mock private AcademicGroupRepository groupRepository;
    @Mock private AcademicFlowRepository flowRepository;
    @Mock private AuditService auditService;
    @Mock private LeaderboardService leaderboardService;

    @Test
    void scoreAdjustmentPublishesNotificationWhenStudentHasUser() {
        ScoreAdjustmentRepository repo = mock(ScoreAdjustmentRepository.class);
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).build();

        when(repo.save(any(ScoreAdjustment.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));

        ScoreAdjustmentService service = new ScoreAdjustmentService(repo, leaderboardService, studentRepository, userRepository);
        service.setEventPublisher(eventPublisher);

        service.createAdjustment(studentId, null, 15, "Отличный доклад", UUID.randomUUID());

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        NotificationEvent event = captor.getValue();
        assertThat(event.type()).isEqualTo(NotificationType.CTF_SCORE_UPDATED);
        assertThat(event.userIds()).containsExactly(userId);
        assertThat(event.link()).isEqualTo("/participant/profile");
        assertThat(event.title()).contains("+15");
    }

    @Test
    void scoreAdjustmentSkipsNotificationWhenStudentHasNoUser() {
        ScoreAdjustmentRepository repo = mock(ScoreAdjustmentRepository.class);
        UUID studentId = UUID.randomUUID();
        when(repo.save(any(ScoreAdjustment.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(Student.builder().id(studentId).userId(null).build()));

        ScoreAdjustmentService service = new ScoreAdjustmentService(repo, leaderboardService, studentRepository, userRepository);
        service.setEventPublisher(eventPublisher);

        service.createAdjustment(studentId, null, -5, "Штраф", UUID.randomUUID());

        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void labCreditUpdatePublishesNotificationOnlyOnChange() {
        StudentLabRepository labRepo = mock(StudentLabRepository.class);
        LabScoreRepository labScoreRepo = mock(LabScoreRepository.class);
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        LabScoreService labScoreService = mock(LabScoreService.class);

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).firstName("Иван").lastName("Петров").build();
        StudentLab lab = StudentLab.builder().student(student).labNumber(2).score(10.0).isAccepted(false).build();

        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "admin"));
        when(labRepo.findByStudentIdAndLabNumber(studentId, 2)).thenReturn(Optional.of(lab));
        when(labRepo.findAllByStudentId(studentId)).thenReturn(List.of(lab));
        when(labScoreRepo.findByStudentId(studentId)).thenReturn(Optional.of(LabScore.builder().student(student).build()));
        when(historyRepo.findAllByStudentIdOrderByCreatedAtDesc(studentId)).thenReturn(List.of());

        StudentLabManagementService service = new StudentLabManagementService(
                studentRepository, labRepo, labScoreRepo, historyRepo, labScoreService
        );
        service.setEventPublisher(eventPublisher);

        service.updateLabCredit(studentId, 2, true, "Зачтено");

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.LAB_UPDATED);
        assertThat(captor.getValue().userIds()).containsExactly(userId);
        assertThat(captor.getValue().link()).isEqualTo("/participant/rating?tab=labs");
        assertThat(captor.getValue().title()).contains("№2").contains("зачтена");
    }

    @Test
    void materialPublicationNotifiesScopedStudents() {
        CourseMaterialRepository materialRepo = mock(CourseMaterialRepository.class);
        FileStorageService storage = mock(FileStorageService.class);
        MultipartFile file = mock(MultipartFile.class);

        UUID groupId = UUID.randomUUID();
        UUID u1 = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИ-1").build();
        Student activeStudent = Student.builder().id(UUID.randomUUID()).userId(u1).status(StudentStatus.ACTIVE).academicGroup(group).build();
        Student blockedStudent = Student.builder().id(UUID.randomUUID()).userId(UUID.randomUUID()).status(StudentStatus.BLOCKED).academicGroup(group).build();
        Student unlinkedStudent = Student.builder().id(UUID.randomUUID()).userId(null).status(StudentStatus.ACTIVE).academicGroup(group).build();

        when(groupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(storage.storeMaterialFile(file)).thenReturn(new FileStorageService.StoredMaterialFile("p/doc.pdf", "doc.pdf", "application/pdf", 10L, true, "PDF"));
        when(materialRepo.save(any(CourseMaterial.class))).thenAnswer(inv -> {
            CourseMaterial m = inv.getArgument(0);
            m.setId(UUID.randomUUID());
            return m;
        });
        when(studentRepository.findByAcademicGroupId(groupId)).thenReturn(List.of(activeStudent, blockedStudent, unlinkedStudent));

        CourseMaterialService service = new CourseMaterialService(
                materialRepo, flowRepository, groupRepository, studentRepository, storage, auditService
        );
        service.setEventPublisher(eventPublisher);

        User admin = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).status(UserStatus.ACTIVE).build();
        service.createMaterial(admin, file, "Лекция 3", "Описание", MaterialCategory.LECTURE, MaterialVisibilityScope.GROUP, null, groupId, true);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.MATERIAL_PUBLISHED);
        assertThat(captor.getValue().userIds()).containsExactly(u1);
        assertThat(captor.getValue().link()).isEqualTo("/participant/materials");
    }

    @Test
    void competitionOpeningNotifiesOnlyAudienceInScope() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        CtfTaskRepository taskRepo = mock(CtfTaskRepository.class);
        @SuppressWarnings("unchecked")
        IMapping<Competition, CompetitionResponse> mapper = mock(IMapping.class);

        UUID flowId = UUID.randomUUID();
        UUID targetGroupId = UUID.randomUUID();
        UUID otherGroupId = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("F1").build();
        AcademicGroup targetGroup = AcademicGroup.builder().id(targetGroupId).name("G1").academicFlow(flow).build();
        AcademicGroup otherGroup = AcademicGroup.builder().id(otherGroupId).name("G2").academicFlow(flow).build();

        UUID uInScope = UUID.randomUUID();
        UUID uOutScope = UUID.randomUUID();
        Student sIn = Student.builder().id(UUID.randomUUID()).userId(uInScope).status(StudentStatus.ACTIVE).academicGroup(targetGroup).build();
        Student sOut = Student.builder().id(UUID.randomUUID()).userId(uOutScope).status(StudentStatus.ACTIVE).academicGroup(otherGroup).build();

        when(groupRepository.findAllById(any())).thenReturn(List.of(targetGroup));
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(sIn, sOut));
        when(compRepo.save(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });
        when(mapper.mapping(any(Competition.class))).thenReturn(null);

        CompetitionService service = new CompetitionService(compRepo, taskRepo, mapper);
        service.setStudentRepository(studentRepository);
        service.setAcademicFlowRepository(flowRepository);
        service.setAcademicGroupRepository(groupRepository);
        service.setEventPublisher(eventPublisher);

        CompetitionRequest request = new CompetitionRequest(
                "Весенний CTF",
                "Открыт!",
                Instant.now(),
                null,
                CompetitionStatus.ACTIVE,
                false,
                false,
                List.of(),
                VisibilityScope.TARGETED,
                List.of(),
                List.of(targetGroupId),
                List.of(),
                false
        );

        service.createCompetition(request);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.COMPETITION_OPENED);
        assertThat(captor.getValue().userIds()).containsExactly(uInScope);
        assertThat(captor.getValue().link()).startsWith("/participant/competitions/");
    }

    @Test
    void studentBindingApproveAndRejectPublishNotifications() {
        @SuppressWarnings("unchecked")
        IMapping<Student, com.arcx.ctfplatform.academic.dto.StudentResponse> mapper = mock(IMapping.class);
        StudentService service = new StudentService(studentRepository, groupRepository, userRepository, mapper);
        service.setEventPublisher(eventPublisher);

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student pending = Student.builder()
                .id(studentId)
                .userId(userId)
                .studentCode("ST-001")
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(pending));
        when(userRepository.findById(userId)).thenReturn(Optional.of(
                User.builder().id(userId).username("u1").role(Role.STUDENT).status(UserStatus.ACTIVE).build()
        ));

        service.approveBinding(studentId, User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build());

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.BINDING_STATUS);
        assertThat(captor.getValue().userIds()).containsExactly(userId);
        assertThat(captor.getValue().link()).isEqualTo("/participant/profile");
        assertThat(captor.getValue().title()).contains("подтверждена");
    }

    @Test
    void quizReviewFinalizePublishesNotification() {
        QuizAttemptRepository attemptRepo = mock(QuizAttemptRepository.class);
        QuizAttemptAnswerRepository answerRepo = mock(QuizAttemptAnswerRepository.class);
        QuizQuestionRepository questionRepo = mock(QuizQuestionRepository.class);
        QuizOptionRepository optionRepo = mock(QuizOptionRepository.class);
        TestRepository testRepo = mock(TestRepository.class);

        UUID attemptId = UUID.randomUUID();
        UUID quizId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();

        QuizAttempt attempt = QuizAttempt.builder()
                .id(attemptId)
                .quizId(quizId)
                .studentId(studentId)
                .status(QuizAttemptStatus.PENDING_REVIEW)
                .build();
        QuizQuestion question = QuizQuestion.builder()
                .id(questionId)
                .testId(quizId)
                .type("TEXT")
                .text("Explain SQLi")
                .points(10)
                .ordering(1)
                .build();
        QuizAttemptAnswer answer = QuizAttemptAnswer.builder()
                .attemptId(attemptId)
                .questionId(questionId)
                .textAnswer("Some answer")
                .awardedPoints(0.0)
                .manuallyGraded(false)
                .build();
        com.arcx.ctfplatform.tests.entity.Test quiz = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(quizId)
                .title("КТ-1")
                .build();
        Student student = Student.builder().id(studentId).userId(userId).firstName("А").lastName("Б").build();
        User reviewer = User.builder().id(UUID.randomUUID()).username("teacher").role(Role.INSTRUCTOR).build();

        when(attemptRepo.findByIdWithLock(attemptId)).thenReturn(Optional.of(attempt));
        when(attemptRepo.findById(attemptId)).thenReturn(Optional.of(attempt));
        when(questionRepo.findAllByTestIdOrderByOrderingAsc(quizId)).thenReturn(List.of(question));
        when(optionRepo.findAllByQuestionIdIn(any())).thenReturn(List.of());
        when(answerRepo.findAllByAttemptId(attemptId)).thenReturn(List.of(answer));
        when(testRepo.findById(quizId)).thenReturn(Optional.of(quiz));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));

        QuizReviewService service = new QuizReviewService(
                attemptRepo, answerRepo, questionRepo, optionRepo, testRepo, studentRepository,
                userRepository, leaderboardService, auditService
        );
        service.setEventPublisher(eventPublisher);

        QuizReviewUpdateRequest req = new QuizReviewUpdateRequest(
                List.of(new QuizReviewUpdateRequest.AnswerGradeItem(questionId, true, 8.5, "Хорошо")),
                "Отличная работа",
                true
        );

        service.reviewAttempt(attemptId, req, reviewer);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.QUIZ_REVIEWED);
        assertThat(captor.getValue().userIds()).containsExactly(userId);
        assertThat(captor.getValue().link()).isEqualTo("/participant/test/" + quizId);
        assertThat(captor.getValue().title()).contains("КТ-1");
        assertThat(captor.getValue().body()).contains("8.5 из 10").contains("Отличная работа");
    }

    @Test
    void studentBindingRejectPublishesNotification() {
        @SuppressWarnings("unchecked")
        IMapping<Student, com.arcx.ctfplatform.academic.dto.StudentResponse> mapper = mock(IMapping.class);
        StudentService service = new StudentService(studentRepository, groupRepository, userRepository, mapper);
        service.setEventPublisher(eventPublisher);

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student pending = Student.builder()
                .id(studentId)
                .userId(userId)
                .studentCode("ST-002")
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(pending));
        when(userRepository.findById(userId)).thenReturn(Optional.of(
                User.builder().id(userId).username("u2").role(Role.STUDENT).status(UserStatus.ACTIVE).build()
        ));

        service.rejectBinding(studentId, User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build());

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.BINDING_STATUS);
        assertThat(captor.getValue().userIds()).containsExactly(userId);
        assertThat(captor.getValue().link()).isEqualTo("/participant/profile");
        assertThat(captor.getValue().title()).contains("отклонена");
    }

    @Test
    void gradebookUpdatePublishesExamKtAndLabNotifications() {
        StudentLabRepository labRepo = mock(StudentLabRepository.class);
        LabScoreService labScoreService = mock(LabScoreService.class);
        GradingService gradingService = mock(GradingService.class);
        AttemptRepository attemptRepo = mock(AttemptRepository.class);
        QuizAttemptRepository quizAttemptRepo = mock(QuizAttemptRepository.class);
        TestRepository testRepo = mock(TestRepository.class);
        PromoCodeClaimRepository promoRepo = mock(PromoCodeClaimRepository.class);
        ScoreAdjustmentRepository adjRepo = mock(ScoreAdjustmentRepository.class);

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Иван")
                .lastName("Иванов")
                .status(StudentStatus.ACTIVE)
                .kt1(5.0)
                .kt1ManualOverride(true)
                .examScore(4)
                .build();
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(10.0).isAccepted(false).build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(quizAttemptRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "admin"));
        when(labRepo.findByStudentIdAndLabNumber(studentId, 1)).thenReturn(Optional.of(lab1));
        when(labRepo.findAllByStudentId(studentId)).thenReturn(List.of(lab1));
        when(attemptRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(adjRepo.findAllByStudentId(studentId)).thenReturn(List.of());

        GradebookService service = new GradebookService(
                studentRepository, groupRepository, labRepo, labScoreService, gradingService,
                attemptRepo, quizAttemptRepo, testRepo, promoRepo, adjRepo, userRepository, leaderboardService
        );
        service.setEventPublisher(eventPublisher);

        GradebookUpdateRequest req = new GradebookUpdateRequest(
                null, Map.of(1, 14.0), Map.of(1, true), 8.0, null, null, null, null, 5, false
        );
        service.updateStudentGradebook(studentId, req);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher, times(3)).publishEvent(captor.capture());

        List<NotificationEvent> events = captor.getAllValues();
        assertThat(events).extracting(NotificationEvent::type)
                .containsExactlyInAnyOrder(
                        NotificationType.EXAM_GRADE_UPDATED,
                        NotificationType.KT_SCORE_UPDATED,
                        NotificationType.LAB_UPDATED
                );
        assertThat(events.stream().filter(e -> e.type() == NotificationType.EXAM_GRADE_UPDATED).findFirst().orElseThrow().title())
                .contains("4 → 5");
        assertThat(events.stream().filter(e -> e.type() == NotificationType.KT_SCORE_UPDATED).findFirst().orElseThrow().body())
                .contains("КТ1");
        assertThat(events.stream().filter(e -> e.type() == NotificationType.LAB_UPDATED).findFirst().orElseThrow().body())
                .contains("ЛР №1");
        assertThat(events.stream().filter(e -> e.type() == NotificationType.LAB_UPDATED).findFirst().orElseThrow().link())
                .isEqualTo("/participant/rating?tab=labs");
    }

    @Test
    void labScoreServicePublishesNotificationsOnDefenseDirectManualAndEligibilityChanges() {
        LabScoreRepository labScoreRepo = mock(LabScoreRepository.class);
        LabScoreHistoryRepository labScoreHistoryRepo = mock(LabScoreHistoryRepository.class);
        StudentLabRepository labRepo = mock(StudentLabRepository.class);

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).firstName("Анна").lastName("Смирнова").build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(labRepo.findByStudentIdAndLabNumber(studentId, 1)).thenReturn(Optional.empty());
        when(labRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(labScoreRepo.findByStudentId(studentId)).thenReturn(Optional.empty());

        LabScoreService service = new LabScoreService(labScoreRepo, labScoreHistoryRepo, labRepo, studentRepository);
        service.setEventPublisher(eventPublisher);

        service.recordLab(studentId, 1, 8.0, 10.0, 5.0, 6.0, 1.0, false);
        service.setScore(studentId, 50, "CSV Import", UUID.randomUUID());
        service.setEligibility(studentId, true);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher, times(3)).publishEvent(captor.capture());
        assertThat(captor.getAllValues()).allMatch(e -> e.type() == NotificationType.LAB_UPDATED);
        assertThat(captor.getAllValues().get(0).title()).contains("№1");
        assertThat(captor.getAllValues().get(1).title()).contains("0 → 50");
        assertThat(captor.getAllValues().get(2).title()).contains("допуск");
    }

    @Test
    void bulkCreditLabWithoutScorePublishesNotificationForNewlyAcceptedOnly() {
        StudentLabRepository labRepo = mock(StudentLabRepository.class);
        LabScoreRepository labScoreRepo = mock(LabScoreRepository.class);
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        LabScoreService labScoreService = mock(LabScoreService.class);

        UUID sNewId = UUID.randomUUID();
        UUID sNewUser = UUID.randomUUID();
        UUID sAlreadyId = UUID.randomUUID();
        Student sNew = Student.builder().id(sNewId).userId(sNewUser).build();
        Student sAlready = Student.builder().id(sAlreadyId).userId(UUID.randomUUID()).build();

        StudentLab alreadyAccepted = StudentLab.builder().student(sAlready).labNumber(3).isAccepted(true).score(12.0).build();
        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "admin"));
        when(studentRepository.findByIdWithAcademicGroup(sNewId)).thenReturn(Optional.of(sNew));
        when(studentRepository.findByIdWithAcademicGroup(sAlreadyId)).thenReturn(Optional.of(sAlready));
        when(labRepo.findByStudentIdAndLabNumber(sNewId, 3)).thenReturn(Optional.empty());
        when(labRepo.findByStudentIdAndLabNumber(sAlreadyId, 3)).thenReturn(Optional.of(alreadyAccepted));
        when(labRepo.findAllByStudentId(sNewId)).thenReturn(List.of());
        when(labScoreRepo.findByStudentId(sNewId)).thenReturn(Optional.empty());

        StudentLabManagementService service = new StudentLabManagementService(
                studentRepository, labRepo, labScoreRepo, historyRepo, labScoreService
        );
        service.setEventPublisher(eventPublisher);

        service.bulkCreditLab(new LabBulkCreditRequest(List.of(sNewId, sAlreadyId), 3, null, "Автозачёт"));

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher, times(1)).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.LAB_UPDATED);
        assertThat(captor.getValue().userIds()).containsExactly(sNewUser);
        assertThat(captor.getValue().title()).contains("№3").contains("зачтена");
    }

    @Test
    void testPublishingAndAudienceExpansionNotifyOnlyNewStudents() {
        TestRepository testRepo = mock(TestRepository.class);
        CtfTaskRepository taskRepo = mock(CtfTaskRepository.class);
        @SuppressWarnings("unchecked")
        IMapping<com.arcx.ctfplatform.tests.entity.Test, com.arcx.ctfplatform.tests.dto.TestResponse> testMapper = mock(IMapping.class);
        @SuppressWarnings("unchecked")
        IMapping<com.arcx.ctfplatform.challenges.entity.CtfTask, com.arcx.ctfplatform.challenges.dto.CtfTaskResponse> taskMapper = mock(IMapping.class);

        UUID flowId = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("F1").build();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("G1").academicFlow(flow).build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow).build();
        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        Student s1 = Student.builder().id(UUID.randomUUID()).userId(u1).status(StudentStatus.ACTIVE).academicGroup(g1).build();
        Student s2 = Student.builder().id(UUID.randomUUID()).userId(u2).status(StudentStatus.ACTIVE).academicGroup(g2).build();

        UUID testId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test existing = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("КТ-2 Тест")
                .status(com.arcx.ctfplatform.tests.entity.TestStatus.DRAFT)
                .type(com.arcx.ctfplatform.tests.entity.TestType.CONTROL_POINT)
                .ktNumber(2)
                .timeLimitMinutes(45)
                .passingScore(60)
                .maxAttempts(2)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(Set.of(g1))
                .build();

        when(testRepo.findById(testId)).thenReturn(Optional.of(existing));
        when(testRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(groupRepository.findAllById(any())).thenAnswer(inv -> {
            java.util.Collection<UUID> ids = inv.getArgument(0);
            return List.of(g1, g2).stream().filter(g -> ids.contains(g.getId())).toList();
        });
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(s1, s2));
        when(testMapper.mapping(any())).thenReturn(new com.arcx.ctfplatform.tests.dto.TestResponse(
                testId, "КТ-2 Тест", null, com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED,
                45, 60, 0, null, Instant.now(), Instant.now(),
                com.arcx.ctfplatform.tests.entity.TestType.CONTROL_POINT, 2, 0,
                VisibilityScope.TARGETED, List.of(), List.of(), List.of(g1Id), List.of("G1"),
                false, true, null, 2, 0
        ));

        com.arcx.ctfplatform.tests.service.TestService service = new com.arcx.ctfplatform.tests.service.TestService(
                testRepo, taskRepo, null, testMapper, taskMapper, leaderboardService
        );
        service.setStudentRepository(studentRepository);
        service.setAcademicFlowRepository(flowRepository);
        service.setAcademicGroupRepository(groupRepository);
        service.setEventPublisher(eventPublisher);

        com.arcx.ctfplatform.tests.dto.TestRequest publishReq = new com.arcx.ctfplatform.tests.dto.TestRequest(
                "КТ-2 Тест", null, com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED,
                45, 60, 0, null, com.arcx.ctfplatform.tests.entity.TestType.CONTROL_POINT, 2,
                VisibilityScope.TARGETED, List.of(), List.of(g1Id), false, true, null, 2
        );
        service.updateTest(testId, publishReq);

        com.arcx.ctfplatform.tests.dto.TestRequest expandReq = new com.arcx.ctfplatform.tests.dto.TestRequest(
                "КТ-2 Тест", null, com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED,
                45, 60, 0, null, com.arcx.ctfplatform.tests.entity.TestType.CONTROL_POINT, 2,
                VisibilityScope.TARGETED, List.of(), List.of(g1Id, g2Id), false, true, null, 2
        );
        service.updateTest(testId, expandReq);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher, times(2)).publishEvent(captor.capture());
        assertThat(captor.getAllValues().get(0).type()).isEqualTo(NotificationType.TEST_OPENED);
        assertThat(captor.getAllValues().get(0).userIds()).containsExactly(u1);
        assertThat(captor.getAllValues().get(0).link()).isEqualTo("/participant/test/" + testId);
        assertThat(captor.getAllValues().get(0).body()).contains("Проходной балл: 60").doesNotContain("%");
        assertThat(captor.getAllValues().get(1).userIds()).containsExactly(u2);
    }

    @Test
    void quizReReviewAndExtraAttemptGrantPublishSpecificNotifications() {
        QuizAttemptRepository attemptRepo = mock(QuizAttemptRepository.class);
        QuizAttemptAnswerRepository answerRepo = mock(QuizAttemptAnswerRepository.class);
        QuizQuestionRepository questionRepo = mock(QuizQuestionRepository.class);
        QuizOptionRepository optionRepo = mock(QuizOptionRepository.class);
        TestRepository testRepo = mock(TestRepository.class);
        com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository grantRepo =
                mock(com.arcx.ctfplatform.tests.repository.TestStudentAttemptGrantRepository.class);

        UUID attemptId = UUID.randomUUID();
        UUID quizId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID questionId = UUID.randomUUID();

        QuizAttempt completed = QuizAttempt.builder()
                .id(attemptId).quizId(quizId).studentId(studentId)
                .status(QuizAttemptStatus.COMPLETED).score(5.0).build();
        QuizQuestion question = QuizQuestion.builder()
                .id(questionId).testId(quizId).type("TEXT").text("Q1").points(10).ordering(1).build();
        QuizAttemptAnswer ans = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(questionId).textAnswer("A").awardedPoints(5.0).manuallyGraded(true).build();
        com.arcx.ctfplatform.tests.entity.Test quiz = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(quizId).title("КТ-2").maxAttempts(1).build();
        Student student = Student.builder().id(studentId).userId(userId).firstName("А").lastName("Б").build();
        User reviewer = User.builder().id(UUID.randomUUID()).username("teacher").role(Role.INSTRUCTOR).build();

        when(attemptRepo.findByIdWithLock(attemptId)).thenReturn(Optional.of(completed));
        when(attemptRepo.findById(attemptId)).thenReturn(Optional.of(completed));
        when(attemptRepo.findAllByQuizIdAndStudentId(quizId, studentId)).thenReturn(List.of(completed));
        when(questionRepo.findAllByTestIdOrderByOrderingAsc(quizId)).thenReturn(List.of(question));
        when(optionRepo.findAllByQuestionIdIn(any())).thenReturn(List.of());
        when(answerRepo.findAllByAttemptId(attemptId)).thenReturn(List.of(ans));
        when(testRepo.findById(quizId)).thenReturn(Optional.of(quiz));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(grantRepo.findByTestIdAndStudentId(quizId, studentId)).thenReturn(Optional.empty());
        when(grantRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));

        QuizReviewService service = new QuizReviewService(
                attemptRepo, answerRepo, questionRepo, optionRepo, testRepo, studentRepository,
                userRepository, leaderboardService, auditService
        );
        service.setEventPublisher(eventPublisher);
        service.setAttemptGrantRepository(grantRepo);

        service.reviewAttempt(attemptId, new QuizReviewUpdateRequest(
                List.of(new QuizReviewUpdateRequest.AnswerGradeItem(questionId, true, 9.0, "Перепроверено")),
                "Поднял балл",
                true
        ), reviewer);

        service.grantExtraAttempt(quizId, studentId, new com.arcx.ctfplatform.tests.dto.GrantAttemptRequest(1, 1), reviewer);

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher, times(2)).publishEvent(captor.capture());
        assertThat(captor.getAllValues().get(0).type()).isEqualTo(NotificationType.QUIZ_REVIEWED);
        assertThat(captor.getAllValues().get(0).title()).contains("обновлены");
        assertThat(captor.getAllValues().get(0).body()).contains("5 → 9 из 10");
        assertThat(captor.getAllValues().get(1).type()).isEqualTo(NotificationType.TEST_ATTEMPT_GRANTED);
        assertThat(captor.getAllValues().get(1).link()).isEqualTo("/participant/test/" + quizId);
    }

    @Test
    void scheduledCompetitionLifecyclePublishesScheduledStartingSoonOpenedAndEndingSoon() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        CtfTaskRepository taskRepo = mock(CtfTaskRepository.class);
        @SuppressWarnings("unchecked")
        IMapping<Competition, CompetitionResponse> mapper = mock(IMapping.class);
        UUID compId = UUID.randomUUID();
        UUID u1 = UUID.randomUUID();
        Student s1 = Student.builder().id(UUID.randomUUID()).userId(u1).status(StudentStatus.ACTIVE).build();
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(s1));
        when(compRepo.save(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            c.setId(compId);
            return c;
        });

        CompetitionService compService = new CompetitionService(compRepo, taskRepo, mapper);
        compService.setStudentRepository(studentRepository);
        compService.setEventPublisher(eventPublisher);

        Instant now = Instant.now();
        Instant futureStart = now.plusSeconds(7200);
        Instant futureEnd = now.plusSeconds(14400);
        compService.createCompetition(new CompetitionRequest(
                "Будущий CTF", "Описание", futureStart, futureEnd, CompetitionStatus.ACTIVE,
                false, false, List.of(), VisibilityScope.ALL, List.of(), List.of(), List.of(), false
        ));

        ArgumentCaptor<NotificationEvent> captor = ArgumentCaptor.forClass(NotificationEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(NotificationType.COMPETITION_SCHEDULED);
        assertThat(captor.getValue().link()).isEqualTo("/participant/competitions/" + compId);
    }

    @Test
    @DisplayName("createCompetition flushes competition row before JDBC dispatch insert to avoid FK failure")
    void createActiveCompetitionFlushesBeforeDispatchInsert() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        CtfTaskRepository taskRepo = mock(CtfTaskRepository.class);
        @SuppressWarnings("unchecked")
        IMapping<Competition, CompetitionResponse> mapper = mock(IMapping.class);
        org.springframework.jdbc.core.simple.JdbcClient jdbcClient =
                mock(org.springframework.jdbc.core.simple.JdbcClient.class);
        org.springframework.jdbc.core.simple.JdbcClient.StatementSpec stmtSpec =
                mock(org.springframework.jdbc.core.simple.JdbcClient.StatementSpec.class);

        UUID compId = UUID.randomUUID();
        Student student = Student.builder().id(UUID.randomUUID()).userId(UUID.randomUUID()).status(StudentStatus.ACTIVE).build();
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(student));
        when(compRepo.save(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            c.setId(compId);
            return c;
        });
        when(mapper.mapping(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            return new CompetitionResponse(
                    c.getId(), c.getTitle(), c.getDescription(), c.getStartDate(), c.getEndDate(),
                    c.getStatus(), c.getCreatedAt(), c.isSumTestPoints(), c.isLeaderboardHidden(),
                    List.of(), List.of(), List.of(), 0, c.getVisibilityScope(),
                    List.of(), List.of(), List.of(), List.of()
            );
        });
        when(jdbcClient.sql(any(String.class))).thenReturn(stmtSpec);
        when(stmtSpec.params(any(Object[].class))).thenReturn(stmtSpec);
        when(stmtSpec.update()).thenReturn(1);

        CompetitionService compService = new CompetitionService(compRepo, taskRepo, mapper);
        compService.setStudentRepository(studentRepository);
        compService.setEventPublisher(eventPublisher);
        compService.setJdbcClient(jdbcClient);

        compService.createCompetition(new CompetitionRequest(
                "Новый активный CTF", null, null, null, CompetitionStatus.ACTIVE,
                false, false, List.of(), VisibilityScope.ALL, List.of(), List.of(), List.of(), false
        ));

        org.mockito.InOrder order = inOrder(compRepo, jdbcClient);
        order.verify(compRepo).save(any(Competition.class));
        order.verify(compRepo).flush();
        order.verify(jdbcClient).sql(any(String.class));
    }
}
