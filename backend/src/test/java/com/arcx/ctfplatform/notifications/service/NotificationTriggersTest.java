package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentService;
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
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.modifiers.service.ScoreAdjustmentService;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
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
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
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
        assertThat(event.type()).isEqualTo(NotificationType.SCORE_ADJUSTMENT);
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
        assertThat(captor.getValue().link()).isEqualTo("/participant/labs");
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
        assertThat(captor.getValue().link()).isEqualTo("/participant/ctf");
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
        assertThat(captor.getValue().link()).isEqualTo("/participant/test");
        assertThat(captor.getValue().title()).contains("КТ-1");
        assertThat(captor.getValue().body()).contains("8.5").contains("Отличная работа");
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
}
