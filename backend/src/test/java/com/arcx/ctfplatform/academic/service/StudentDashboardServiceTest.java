package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StudentDashboardServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private GradebookService gradebookService;
    @Mock
    private GradingService gradingService;
    @Mock
    private CompetitionRepository competitionRepository;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private StudentLabManagementService studentLabManagementService;
    @Mock
    private CourseMaterialRepository courseMaterialRepository;

    private StudentDashboardService service;

    @BeforeEach
    void setUp() {
        service = new StudentDashboardService(
                studentRepository,
                gradebookService,
                gradingService,
                competitionRepository,
                attemptRepository,
                testRepository,
                quizAttemptRepository,
                studentLabManagementService,
                courseMaterialRepository
        );
    }

    @Test
    @DisplayName("aggregates active/upcoming competitions, available tests, labs summary, next grade and latest 5 materials")
    void aggregatesDashboardData() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();

        User user = User.builder().id(userId).username("ivanov").email("ivanov@test.ru").role(Role.STUDENT).build();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Flow 1").build();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("ИУ5-61Б").academicFlow(flow).build();
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Иван")
                .lastName("Иванов")
                .academicGroup(group)
                .studentCode("STU-01")
                .status(StudentStatus.ACTIVE)
                .build();

        GradebookRowDto gbRow = new GradebookRowDto(
                studentId, 1, 1, "Иванов Иван", "STU-01", groupId, "ИУ5-61Б", "ACTIVE",
                Map.of(), 90.0, 5, true, 62.94,
                10.0, 10.0, 5.0, 0.0, 25.0, 62.5, 115.0,
                32, 0.8, 80.0, "tok", 67.10, null, 3, 3,
                20.0, 20.0, 0.0, 0.0, 40.0, 183.0, 40, 3
        );

        UUID task1Id = UUID.randomUUID();
        UUID task2Id = UUID.randomUUID();
        UUID reserveTaskId = UUID.randomUUID();
        CtfTask task1 = new CtfTask();
        task1.setId(task1Id);
        task1.setPool("MAIN");
        CtfTask task2 = new CtfTask();
        task2.setId(task2Id);
        task2.setPool("MAIN");
        CtfTask reserve = new CtfTask();
        reserve.setId(reserveTaskId);
        reserve.setPool("RESERVE");

        Instant now = Instant.now();
        UUID activeCompId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(activeCompId)
                .title("Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(now.minus(1, ChronoUnit.HOURS))
                .endDate(now.plus(2, ChronoUnit.HOURS))
                .visibilityScope(VisibilityScope.ALL)
                .tasks(new LinkedHashSet<>(Set.of(task1, task2, reserve)))
                .testMode(false)
                .build();
        UUID upcomingCompId = UUID.randomUUID();
        Competition upcomingComp = Competition.builder()
                .id(upcomingCompId)
                .title("Upcoming CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(now.plus(1, ChronoUnit.DAYS))
                .endDate(now.plus(2, ChronoUnit.DAYS))
                .visibilityScope(VisibilityScope.ALL)
                .tasks(new LinkedHashSet<>(Set.of(task1)))
                .testMode(true)
                .build();

        Attempt solved = Attempt.builder()
                .id(UUID.randomUUID())
                .taskId(task1Id)
                .competitionId(activeCompId)
                .studentId(studentId)
                .isCorrect(true)
                .scoreAwarded(100)
                .build();

        UUID testOpenId = UUID.randomUUID();
        UUID testDoneId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test openTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testOpenId)
                .title("KT 2")
                .status(TestStatus.PUBLISHED)
                .visibilityScope(VisibilityScope.ALL)
                .timeLimitMinutes(45)
                .build();
        com.arcx.ctfplatform.tests.entity.Test doneTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testDoneId)
                .title("KT 1")
                .status(TestStatus.PUBLISHED)
                .visibilityScope(VisibilityScope.ALL)
                .timeLimitMinutes(30)
                .build();
        QuizAttempt completedAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testDoneId)
                .studentId(studentId)
                .status(QuizAttemptStatus.COMPLETED)
                .build();
        QuizAttempt inProgressAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testOpenId)
                .studentId(studentId)
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();

        StudentLabsOverviewDto labsOverview = new StudentLabsOverviewDto(
                studentId, "Иванов Иван", "STU-01", groupId, "ИУ5-61Б", "ACTIVE",
                90.0, 143.0, 62.94, 5, 2, 1, true, List.of()
        );

        List<CourseMaterial> materials = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            materials.add(CourseMaterial.builder()
                    .id(UUID.randomUUID())
                    .title("Material " + i)
                    .category(i == 1 ? MaterialCategory.LECTURE : MaterialCategory.LAB)
                    .visibilityScope(MaterialVisibilityScope.ALL)
                    .published(true)
                    .createdAt(now.minus(i, ChronoUnit.HOURS))
                    .build());
        }

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("ivanov")).thenReturn(Optional.of(gbRow));
        when(gradingService.loadAllValidScales()).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(solved));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE))
                .thenReturn(List.of(activeComp, upcomingComp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(openTest, doneTest));
        when(quizAttemptRepository.findAllByStudentId(studentId))
                .thenReturn(List.of(completedAttempt, inProgressAttempt));
        when(studentLabManagementService.getStudentLabsOverviewForStudent(studentId)).thenReturn(labsOverview);
        when(courseMaterialRepository.findVisibleForStudent(flowId, groupId)).thenReturn(materials);

        StudentDashboardResponse response = service.getDashboard(user);

        assertEquals("Иванов Иван", response.fullName());
        assertEquals("ИУ5-61Б", response.groupName());
        assertEquals("ACTIVE", response.bindingStatus());
        assertEquals(67.10, response.totalScore(), 0.001);
        assertEquals(3, response.currentGrade());
        assertEquals(4, response.nextGrade());
        assertEquals(2.90, response.pointsToNextGrade(), 0.001);
        assertEquals(3, response.gradeTargets().size());
        assertEquals(3, response.gradeTargets().get(0).grade());
        assertEquals(50.0, response.gradeTargets().get(0).threshold(), 0.001);
        assertEquals(0.0, response.gradeTargets().get(0).pointsRemaining(), 0.001);
        assertTrue(response.gradeTargets().get(0).achieved());
        assertEquals(4, response.gradeTargets().get(1).grade());
        assertEquals(70.0, response.gradeTargets().get(1).threshold(), 0.001);
        assertEquals(2.90, response.gradeTargets().get(1).pointsRemaining(), 0.001);
        assertFalse(response.gradeTargets().get(1).achieved());
        assertEquals(5, response.gradeTargets().get(2).grade());
        assertEquals(85.0, response.gradeTargets().get(2).threshold(), 0.001);
        assertEquals(17.90, response.gradeTargets().get(2).pointsRemaining(), 0.001);
        assertFalse(response.gradeTargets().get(2).achieved());
        assertEquals(90.0, response.labScore(), 0.001);
        assertEquals(143.0, response.labMax(), 0.001);
        assertEquals(32, response.ctfScore());
        assertEquals(25.0, response.ktScore(), 0.001);
        assertEquals(40.0, response.ktMax(), 0.001);
        assertEquals(40, response.ctfNorm());
        assertTrue(response.isEligible());
        assertEquals(62.94, response.lPercent(), 0.001);
        assertEquals(62.5, response.kPercent(), 0.001);
        assertEquals(80.0, response.cPercent(), 0.001);
        assertNull(response.examScore());
        assertTrue(response.gradingScale().isEmpty());

        assertEquals(1, response.activeCompetitions().size());
        assertEquals(activeCompId, response.activeCompetitions().get(0).id());
        assertEquals(1, response.activeCompetitions().get(0).solvedCount());
        assertEquals(2, response.activeCompetitions().get(0).totalTasks());

        assertEquals(1, response.upcomingCompetitions().size());
        assertEquals(upcomingCompId, response.upcomingCompetitions().get(0).id());
        assertTrue(response.upcomingCompetitions().get(0).testMode());

        assertEquals(1, response.availableTests().size());
        assertEquals(testOpenId, response.availableTests().get(0).id());
        assertTrue(response.availableTests().get(0).inProgress());
        assertEquals(1, response.availableTests().get(0).remainingAttempts());

        assertEquals(5, response.labsSummary().completedCount());
        assertEquals(8, response.labsSummary().totalCount());
        assertEquals(2, response.labsSummary().pendingCount());

        assertEquals(5, response.recentMaterials().size());
        assertEquals("Material 1", response.recentMaterials().get(0).title());
        assertEquals("Лекция", response.recentMaterials().get(0).categoryName());
    }

    @Test
    @DisplayName("handles pending binding verification without calling gradebook or competitions")
    void handlesPendingBindingStudent() {
        UUID userId = UUID.randomUUID();
        User user = User.builder().id(userId).username("newbie").email("newbie@test.ru").role(Role.STUDENT).build();
        Student student = Student.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .firstName("Пётр")
                .lastName("Петров")
                .studentCode("STU-02")
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(courseMaterialRepository.findVisibleForStudent(null, null)).thenReturn(List.of());

        StudentDashboardResponse response = service.getDashboard(user);

        assertEquals("Петров Пётр", response.fullName());
        assertEquals("PENDING_BINDING_VERIFICATION", response.bindingStatus());
        assertNull(response.currentGrade());
        assertFalse(response.isEligible());
        assertEquals(100.0, response.ktMax(), 0.001);
        assertEquals(40, response.ctfNorm());
        assertTrue(response.gradingScale().isEmpty());
        assertTrue(response.activeCompetitions().isEmpty());
        assertTrue(response.availableTests().isEmpty());
        verifyNoInteractions(gradebookService, competitionRepository, testRepository, studentLabManagementService);
    }

    @Test
    @DisplayName("uses custom grading scale thresholds for pointsToNextGrade and returns null nextGrade at grade 5")
    void usesCustomGradingScale() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        User user = User.builder().id(userId).username("smart").email("smart@test.ru").role(Role.STUDENT).build();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Flow").build();
        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("G1").academicFlow(flow).build();
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Анна")
                .lastName("Сидорова")
                .academicGroup(group)
                .studentCode("STU-03")
                .status(StudentStatus.ACTIVE)
                .build();

        GradebookRowDto gbRow = new GradebookRowDto(
                studentId, 1, 1, "Сидорова Анна", "STU-03", group.getId(), "G1", "ACTIVE",
                Map.of(), 100.0, 6, true, 70.0,
                10.0, 10.0, 10.0, 10.0, 40.0, 80.0, 140.0,
                40, 1.0, 100.0, "tok", 78.0, null, 4, 4,
                10.0, 10.0, 10.0, 10.0, 40.0, 183.0, 40, 4
        );

        GradingScale scale5 = GradingScale.builder()
                .id(UUID.randomUUID())
                .flowId(flowId)
                .grade(5)
                .minCoefficient(new BigDecimal("90"))
                .maxCoefficient(new BigDecimal("100"))
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("smart")).thenReturn(Optional.of(gbRow));
        when(gradingService.loadAllValidScales()).thenReturn(List.of(scale5));
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(studentLabManagementService.getStudentLabsOverviewForStudent(studentId)).thenReturn(null);
        when(courseMaterialRepository.findVisibleForStudent(flowId, group.getId())).thenReturn(List.of());

        StudentDashboardResponse response = service.getDashboard(user);

        assertEquals(4, response.currentGrade());
        assertEquals(5, response.nextGrade());
        assertEquals(12.0, response.pointsToNextGrade(), 0.001);
        assertEquals(90.0, response.gradeTargets().get(2).threshold(), 0.001);
        assertEquals(12.0, response.gradeTargets().get(2).pointsRemaining(), 0.001);
        assertFalse(response.gradeTargets().get(2).achieved());
    }

    @Test
    @DisplayName("Marks active competition accessLocked based on required published tests")
    void marksActiveCompetitionAccessLocked() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        UUID reqTestId = UUID.randomUUID();
        User user = User.builder().id(userId).username("gated").role(Role.STUDENT).build();
        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("G1").build();
        Student student = Student.builder().id(studentId).userId(userId).academicGroup(group).status(StudentStatus.ACTIVE).build();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Gated CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .build();
        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(reqTestId)
                .competitionId(compId)
                .title("Entry Test")
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("gated")).thenReturn(Optional.empty());
        when(gradingService.loadAllValidScales()).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(comp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        when(studentLabManagementService.getStudentLabsOverviewForStudent(studentId)).thenReturn(null);
        when(courseMaterialRepository.findVisibleForStudent(null, group.getId())).thenReturn(List.of());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        StudentDashboardResponse locked = service.getDashboard(user);
        assertEquals(1, locked.activeCompetitions().size());
        assertTrue(locked.activeCompetitions().get(0).accessLocked());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(reqTestId).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(60.0).build()
        ));
        StudentDashboardResponse unlocked = service.getDashboard(user);
        assertTrue(!unlocked.activeCompetitions().get(0).accessLocked());
    }

    @Test
    @DisplayName("Includes completed test in availableTests when student still has remaining attempts")
    void includesRetakableTestInAvailableTests() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        User user = User.builder().id(userId).username("retake").role(Role.STUDENT).build();
        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("G1").build();
        Student student = Student.builder().id(studentId).userId(userId).academicGroup(group).status(StudentStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test retakableTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId).title("Retake Test").status(TestStatus.PUBLISHED).maxAttempts(2).timeLimitMinutes(30).build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("retake")).thenReturn(Optional.empty());
        when(gradingService.loadAllValidScales()).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(retakableTest));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).attemptNumber(1)
                        .status(QuizAttemptStatus.COMPLETED).score(40.0).build()
        ));
        when(studentLabManagementService.getStudentLabsOverviewForStudent(studentId)).thenReturn(null);
        when(courseMaterialRepository.findVisibleForStudent(null, group.getId())).thenReturn(List.of());

        StudentDashboardResponse resp = service.getDashboard(user);
        assertEquals(1, resp.availableTests().size());
        assertEquals(1, resp.availableTests().get(0).remainingAttempts());
    }

    @Test
    @DisplayName("defaults ktMax to 100 and ctfNorm to 40 when zero, and exposes examScore and flow grading scale")
    void populatesCalculatorDefaultsWhenKtMaxIsZeroAndExposesExamScoreAndFlowScale() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        User user = User.builder().id(userId).username("calc").role(Role.STUDENT).build();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Flow").build();
        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("G1").academicFlow(flow).build();
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Олег")
                .lastName("Тестов")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        GradebookRowDto gbRow = new GradebookRowDto(
                studentId, 1, 1, "Тестов Олег", "STU-09", group.getId(), "G1", "ACTIVE",
                Map.of(), 100.0, 8, true, 69.93,
                0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 100.0,
                20, 0.5, 50.0, "tok", 47.47, 4, 4, 4,
                0.0, 0.0, 0.0, 0.0, 0.0, 143.0, 0, 2
        );

        GradingScale scale5 = GradingScale.builder()
                .id(UUID.randomUUID())
                .flowId(flowId)
                .grade(5)
                .minCoefficient(new BigDecimal("90"))
                .maxCoefficient(new BigDecimal("100"))
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("calc")).thenReturn(Optional.of(gbRow));
        when(gradingService.loadAllValidScales()).thenReturn(List.of(scale5));
        when(gradingService.resolveScaleIntervals(flowId, List.of(scale5)))
                .thenReturn(List.of(new GradingService.ScaleInterval(90.0, 100.0, 5)));
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        when(studentLabManagementService.getStudentLabsOverviewForStudent(studentId)).thenReturn(null);
        when(courseMaterialRepository.findVisibleForStudent(flowId, group.getId())).thenReturn(List.of());

        StudentDashboardResponse resp = service.getDashboard(user);

        assertEquals(100.0, resp.ktMax(), 0.001);
        assertEquals(40, resp.ctfNorm());
        assertTrue(resp.isEligible());
        assertEquals(4, resp.examScore());
        assertEquals(List.of(new StudentDashboardResponse.GradingScaleInterval(90.0, 100.0, 5)), resp.gradingScale());
    }
}
