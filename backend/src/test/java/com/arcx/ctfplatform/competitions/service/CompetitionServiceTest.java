package com.arcx.ctfplatform.competitions.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.dto.CompetitionRequest;
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CompetitionServiceTest {

    @Mock
    private CompetitionRepository competitionRepository;
    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private StudentRepository studentRepository;

    private CompetitionService competitionService;

    @BeforeEach
    void setUp() {
        competitionService = new CompetitionService(
                competitionRepository,
                ctfTaskRepository,
                new CompetitionResponse.Mapper()
        );
        competitionService.setStudentRepository(studentRepository);
    }

    @Test
    @DisplayName("Students do not see tasks of ACTIVE competition before startDate")
    void testHideTasksBeforeStartDateForStudent() {
        UUID compId = UUID.randomUUID();
        UUID studentUserId = UUID.randomUUID();
        CtfTask mainTask = new CtfTask();
        mainTask.setId(UUID.randomUUID());
        mainTask.setTitle("Secret Task");
        mainTask.setDescription("Secret Description");
        mainTask.setPool("MAIN");

        Competition upcoming = Competition.builder()
                .id(compId)
                .title("Future CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(5, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(mainTask)))
                .build();

        User student = User.builder().id(studentUserId).role(Role.STUDENT).build();
        User admin = User.builder().id(UUID.randomUUID()).role(Role.ADMIN).build();
        Student activeProfile = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUserId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(studentUserId)).thenReturn(Optional.of(activeProfile));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(upcoming));
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(upcoming));

        List<CompetitionResponse> studentList = competitionService.getCompetitionsForUser(student);
        assertEquals(1, studentList.size());
        assertTrue(studentList.get(0).tasks().isEmpty());

        CompetitionResponse studentById = competitionService.getCompetitionByIdForUser(compId, student);
        assertTrue(studentById.tasks().isEmpty());

        CompetitionResponse adminById = competitionService.getCompetitionByIdForUser(compId, admin);
        assertEquals(1, adminById.tasks().size());
    }

    @Test
    @DisplayName("Students see non-RESERVE tasks once competition startDate has passed")
    void testShowNonReserveTasksAfterStartDateForStudent() {
        UUID compId = UUID.randomUUID();
        UUID studentUserId = UUID.randomUUID();
        CtfTask mainTask = new CtfTask();
        mainTask.setId(UUID.randomUUID());
        mainTask.setTitle("Visible Task");
        mainTask.setPool("MAIN");

        CtfTask reserveTask = new CtfTask();
        reserveTask.setId(UUID.randomUUID());
        reserveTask.setTitle("Hidden Reserve Task");
        reserveTask.setPool("RESERVE");

        Competition started = Competition.builder()
                .id(compId)
                .title("Live CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(List.of(mainTask, reserveTask)))
                .build();

        User student = User.builder().id(studentUserId).role(Role.STUDENT).build();
        Student activeProfile = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUserId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(studentUserId)).thenReturn(Optional.of(activeProfile));
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(started));

        CompetitionResponse resp = competitionService.getCompetitionByIdForUser(compId, student);
        assertEquals(1, resp.tasks().size());
        assertEquals(mainTask.getId(), resp.tasks().get(0).id());
    }

    @Test
    @DisplayName("Issue #32: CompetitionService enriches tasks with solvedCount and firstBloodTaken via batch query")
    void testTasksIncludeSolvedCountAndFirstBloodTaken() {
        com.arcx.ctfplatform.attempts.repository.AttemptRepository attemptRepository =
                org.mockito.Mockito.mock(com.arcx.ctfplatform.attempts.repository.AttemptRepository.class);
        competitionService.setAttemptRepository(attemptRepository);

        UUID compId = UUID.randomUUID();
        UUID studentUserId = UUID.randomUUID();
        CtfTask takenTask = new CtfTask();
        takenTask.setId(UUID.randomUUID());
        takenTask.setTitle("FB Taken");
        takenTask.setFirstBloodOnly(true);
        takenTask.setPool("MAIN");

        CtfTask openTask = new CtfTask();
        openTask.setId(UUID.randomUUID());
        openTask.setTitle("FB Open");
        openTask.setFirstBloodOnly(true);
        openTask.setPool("MAIN");

        Competition live = Competition.builder()
                .id(compId)
                .title("Live CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(List.of(takenTask, openTask)))
                .build();

        User student = User.builder().id(studentUserId).role(Role.STUDENT).build();
        Student activeProfile = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUserId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(studentUserId)).thenReturn(Optional.of(activeProfile));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(live));
        when(attemptRepository.countCorrectAttemptsByTaskIdIn(List.of(takenTask.getId(), openTask.getId())))
                .thenReturn(List.<Object[]>of(new Object[] { takenTask.getId(), 1L }));

        List<CompetitionResponse> comps = competitionService.getCompetitionsForUser(student);
        assertEquals(1, comps.size());
        var tasks = comps.get(0).tasks();
        assertEquals(2, tasks.size());
        assertEquals(1L, tasks.get(0).solvedCount());
        assertTrue(tasks.get(0).firstBloodTaken());
        assertEquals(0L, tasks.get(1).solvedCount());
        assertFalse(tasks.get(1).firstBloodTaken());
    }

    @Test
    @DisplayName("Issue #78: PENDING_BINDING_VERIFICATION and DISQUALIFIED students do not receive competition tasks")
    void testUnverifiedAndDisqualifiedStudentsDoNotReceiveCompetitionTasks() {
        UUID compId = UUID.randomUUID();
        UUID pendingUserId = UUID.randomUUID();
        UUID disqualifiedUserId = UUID.randomUUID();

        CtfTask mainTask = new CtfTask();
        mainTask.setId(UUID.randomUUID());
        mainTask.setTitle("Protected Task");
        mainTask.setPool("MAIN");

        Competition live = Competition.builder()
                .id(compId)
                .title("Live CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(List.of(mainTask)))
                .build();

        User pendingUser = User.builder().id(pendingUserId).role(Role.STUDENT).build();
        User disqualifiedUser = User.builder().id(disqualifiedUserId).role(Role.STUDENT).build();

        when(studentRepository.findByUserId(pendingUserId)).thenReturn(Optional.of(
                Student.builder().id(UUID.randomUUID()).userId(pendingUserId).status(StudentStatus.PENDING_BINDING_VERIFICATION).build()
        ));
        when(studentRepository.findByUserId(disqualifiedUserId)).thenReturn(Optional.of(
                Student.builder().id(UUID.randomUUID()).userId(disqualifiedUserId).status(StudentStatus.DISQUALIFIED).build()
        ));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(live));
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(live));

        assertTrue(competitionService.getCompetitionsForUser(pendingUser).get(0).tasks().isEmpty());
        assertTrue(competitionService.getCompetitionByIdForUser(compId, disqualifiedUser).tasks().isEmpty());
    }

    @Test
    @DisplayName("deleteCompetition deletes attempts, legacy exclusive-task attempts, score adjustments, files, and broadcasts update")
    void testDeleteCompetitionCleansAttemptsAdjustmentsFilesAndBroadcasts() {
        AttemptRepository attemptRepository = mock(AttemptRepository.class);
        ScoreAdjustmentRepository scoreAdjustmentRepository = mock(ScoreAdjustmentRepository.class);
        TestRepository testRepository = mock(TestRepository.class);
        LeaderboardService leaderboardService = mock(LeaderboardService.class);
        FileStorageService fileStorageService = mock(FileStorageService.class);

        CompetitionService fullService = new CompetitionService(
                competitionRepository,
                ctfTaskRepository,
                new CompetitionResponse.Mapper(),
                scoreAdjustmentRepository,
                attemptRepository,
                studentRepository,
                null,
                testRepository,
                leaderboardService,
                fileStorageService
        );

        UUID compId = UUID.randomUUID();
        UUID otherCompId = UUID.randomUUID();
        CtfTask exclusiveTask = new CtfTask();
        exclusiveTask.setId(UUID.randomUUID());
        CtfTask sharedCompTask = new CtfTask();
        sharedCompTask.setId(UUID.randomUUID());
        CtfTask sharedTestTask = new CtfTask();
        sharedTestTask.setId(UUID.randomUUID());

        Competition target = Competition.builder()
                .id(compId)
                .title("Deleted CTF")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(List.of(exclusiveTask, sharedCompTask, sharedTestTask)))
                .build();
        Competition otherComp = Competition.builder()
                .id(otherCompId)
                .title("Other CTF")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(List.of(sharedCompTask)))
                .build();
        com.arcx.ctfplatform.tests.entity.Test linkedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID())
                .tasks(List.of(sharedTestTask))
                .build();

        when(competitionRepository.findById(compId)).thenReturn(Optional.of(target));
        when(competitionRepository.findAll()).thenReturn(List.of(target, otherComp));
        when(testRepository.findAll()).thenReturn(List.of(linkedTest));
        when(attemptRepository.findFilePathsByCompetitionId(compId)).thenReturn(List.of("uploads/comp-file.zip"));
        when(attemptRepository.findFilePathsByCompetitionIdIsNullAndTaskIdIn(Set.of(exclusiveTask.getId())))
                .thenReturn(List.of("uploads/legacy-file.zip"));

        fullService.deleteCompetition(compId);

        InOrder order = inOrder(
                competitionRepository,
                attemptRepository,
                scoreAdjustmentRepository,
                fileStorageService,
                leaderboardService
        );
        order.verify(competitionRepository).findById(compId);
        order.verify(attemptRepository).deleteByCompetitionId(compId);
        order.verify(attemptRepository).deleteByCompetitionIdIsNullAndTaskIdIn(Set.of(exclusiveTask.getId()));
        order.verify(scoreAdjustmentRepository).deleteByCompetitionId(compId);
        order.verify(competitionRepository).deleteById(compId);
        order.verify(fileStorageService).deleteQuietly("uploads/comp-file.zip");
        order.verify(fileStorageService).deleteQuietly("uploads/legacy-file.zip");
        order.verify(leaderboardService).broadcastUpdate();

        verify(scoreAdjustmentRepository, never()).unlinkByCompetitionId(any());
    }

    @Test
    @DisplayName("deleteCompetition handles missing competition safely and broadcasts leaderboard update")
    void testDeleteMissingCompetitionSafely() {
        AttemptRepository attemptRepository = mock(AttemptRepository.class);
        ScoreAdjustmentRepository scoreAdjustmentRepository = mock(ScoreAdjustmentRepository.class);
        LeaderboardService leaderboardService = mock(LeaderboardService.class);

        CompetitionService fullService = new CompetitionService(
                competitionRepository,
                ctfTaskRepository,
                new CompetitionResponse.Mapper(),
                scoreAdjustmentRepository,
                attemptRepository,
                studentRepository,
                null,
                null,
                leaderboardService,
                null
        );

        UUID missingId = UUID.randomUUID();
        when(competitionRepository.findById(missingId)).thenReturn(Optional.empty());

        fullService.deleteCompetition(missingId);

        verify(attemptRepository).deleteByCompetitionId(missingId);
        verify(attemptRepository, never()).deleteByCompetitionIdIsNullAndTaskIdIn(any());
        verify(scoreAdjustmentRepository).deleteByCompetitionId(missingId);
        verify(competitionRepository).deleteById(missingId);
        verify(leaderboardService).broadcastUpdate();
    }

    @Test
    @DisplayName("updateCompetition and linkTasksToCompetition broadcast leaderboard update")
    void testUpdateAndLinkTasksBroadcastLeaderboardUpdate() {
        LeaderboardService leaderboardService = mock(LeaderboardService.class);
        competitionService.setLeaderboardService(leaderboardService);

        UUID compId = UUID.randomUUID();
        Competition existing = Competition.builder()
                .id(compId)
                .title("CTF")
                .status(CompetitionStatus.DRAFT)
                .build();
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(existing));
        when(competitionRepository.save(any(Competition.class))).thenAnswer(inv -> inv.getArgument(0));

        CompetitionRequest request = new CompetitionRequest(
                "CTF Updated",
                "Desc",
                Instant.now().minus(1, ChronoUnit.HOURS),
                Instant.now().plus(2, ChronoUnit.HOURS),
                CompetitionStatus.ACTIVE,
                false,
                false,
                List.of()
        );
        competitionService.updateCompetition(compId, request);

        CtfTask task = new CtfTask();
        task.setId(UUID.randomUUID());
        when(ctfTaskRepository.findAllById(List.of(task.getId()))).thenReturn(List.of(task));
        competitionService.linkTasksToCompetition(compId, List.of(task.getId()));

        verify(leaderboardService, org.mockito.Mockito.times(2)).broadcastUpdate();
    }

    @Test
    @DisplayName("getAllCompetitionsForAdmin(false) returns taskIds and tasksCount without loading tasks or solve stats")
    void testGetAllCompetitionsForAdminSummaryMode() {
        AttemptRepository attemptRepository = mock(AttemptRepository.class);
        competitionService.setAttemptRepository(attemptRepository);

        UUID compId = UUID.randomUUID();
        UUID task1 = UUID.randomUUID();
        UUID task2 = UUID.randomUUID();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Summary CTF")
                .status(CompetitionStatus.ACTIVE)
                .hiddenStudentIds(List.of())
                .build();

        when(competitionRepository.findAll()).thenReturn(List.of(comp));
        when(competitionRepository.findAllCompetitionTaskIds()).thenReturn(List.of(
                new Object[] { compId, task1 },
                new Object[] { compId, task2 }
        ));

        List<CompetitionResponse> result = competitionService.getAllCompetitionsForAdmin(false);
        assertEquals(1, result.size());
        assertTrue(result.get(0).tasks().isEmpty());
        assertEquals(List.of(task1, task2), result.get(0).taskIds());
        assertEquals(2, result.get(0).tasksCount());
        verifyNoInteractions(attemptRepository);
    }

    @Test
    @DisplayName("getCompetitionsForUser(student, false) returns metadata only without exposing taskIds or hiddenStudentIds")
    void testGetCompetitionsForStudentSummaryMode() {
        UUID compId = UUID.randomUUID();
        UUID hiddenStudentId = UUID.randomUUID();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Live CTF")
                .status(CompetitionStatus.ACTIVE)
                .hiddenStudentIds(List.of(hiddenStudentId))
                .build();
        User student = User.builder().id(UUID.randomUUID()).role(Role.STUDENT).build();

        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(comp));

        List<CompetitionResponse> result = competitionService.getCompetitionsForUser(student, false);
        assertEquals(1, result.size());
        assertTrue(result.get(0).tasks().isEmpty());
        assertTrue(result.get(0).taskIds().isEmpty());
        assertEquals(0, result.get(0).tasksCount());
        assertTrue(result.get(0).hiddenStudentIds().isEmpty());
        verify(competitionRepository, never()).findAllCompetitionTaskIds();
    }

    @Test
    @DisplayName("StudentScoreCalculator.buildTaskScope with projection rows excludes RESERVE and test tasks")
    void testBuildTaskScopeFromProjectionRows() {
        UUID activeCompId = UUID.randomUUID();
        UUID otherCompId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        UUID mainTaskId = UUID.randomUUID();
        UUID reserveTaskId = UUID.randomUUID();
        UUID otherTaskId = UUID.randomUUID();
        UUID testTaskId = UUID.randomUUID();

        Competition activeComp = Competition.builder()
                .id(activeCompId)
                .title("Active")
                .status(CompetitionStatus.ACTIVE)
                .build();
        Competition otherComp = Competition.builder()
                .id(otherCompId)
                .title("Other")
                .status(CompetitionStatus.COMPLETED)
                .build();
        com.arcx.ctfplatform.tests.entity.Test testEntity = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT 1")
                .build();

        StudentScoreCalculator.CompetitionTaskScope scope = StudentScoreCalculator.buildTaskScope(
                activeComp,
                List.of(activeComp, otherComp),
                List.of(testEntity),
                List.of(
                        new Object[] { activeCompId, mainTaskId, "MAIN" },
                        new Object[] { activeCompId, reserveTaskId, "RESERVE" },
                        new Object[] { otherCompId, otherTaskId, "MAIN" }
                ),
                List.<Object[]>of(new Object[] { testId, testTaskId })
        );

        assertEquals(activeCompId, scope.activeCompetitionId());
        assertTrue(scope.isTaskIncluded(mainTaskId));
        assertFalse(scope.isTaskIncluded(reserveTaskId));
        assertFalse(scope.isTaskIncluded(otherTaskId));
        assertFalse(scope.isTaskIncluded(testTaskId));
    }

    @Test
    @DisplayName("Audience scoping: student sees ALL + own group/stream competitions (including COMPLETED) and is blocked from other groups")
    void testAudienceScopingForCompetitions() {
        UUID flow1Id = UUID.randomUUID();
        UUID group1Id = UUID.randomUUID();
        UUID group2Id = UUID.randomUUID();
        UUID group3Id = UUID.randomUUID();

        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Поток 1").academicYear("2026").build();
        AcademicGroup g1 = AcademicGroup.builder().id(group1Id).name("ГР-1").academicFlow(flow1).build();
        AcademicGroup g2 = AcademicGroup.builder().id(group2Id).name("ГР-2").academicFlow(flow1).build();
        AcademicGroup g3 = AcademicGroup.builder().id(group3Id).name("ГР-3").build();

        Competition compAll = Competition.builder()
                .id(UUID.randomUUID())
                .title("All CTF")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.ALL)
                .build();
        Competition compGroup1And2 = Competition.builder()
                .id(UUID.randomUUID())
                .title("G1+G2 Past CTF")
                .status(CompetitionStatus.COMPLETED)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g1, g2)))
                .build();
        Competition compGroup3 = Competition.builder()
                .id(UUID.randomUUID())
                .title("G3 CTF")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g3)))
                .build();

        UUID student1UserId = UUID.randomUUID();
        User student1User = User.builder().id(student1UserId).role(Role.STUDENT).build();
        Student student1 = Student.builder()
                .id(UUID.randomUUID())
                .userId(student1UserId)
                .academicGroup(g1)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(student1UserId)).thenReturn(Optional.of(student1));
        when(competitionRepository.findAll()).thenReturn(List.of(compAll, compGroup1And2, compGroup3));
        when(competitionRepository.findById(compGroup3.getId())).thenReturn(Optional.of(compGroup3));

        List<CompetitionResponse> visible = competitionService.getCompetitionsForUser(student1User, false);
        assertEquals(2, visible.size());
        assertTrue(visible.stream().anyMatch(c -> c.id().equals(compAll.getId())));
        assertTrue(visible.stream().anyMatch(c -> c.id().equals(compGroup1And2.getId())));
        assertFalse(visible.stream().anyMatch(c -> c.id().equals(compGroup3.getId())));

        assertThrows(AccessDeniedException.class,
                () -> competitionService.getCompetitionByIdForUser(compGroup3.getId(), student1User));
    }

    @Test
    @DisplayName("Audience scoping: TARGETED competition rejects empty flows and groups")
    void testTargetedCompetitionRequiresTargets() {
        AcademicFlowRepository flowRepo = mock(AcademicFlowRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        competitionService.setAcademicFlowRepository(flowRepo);
        competitionService.setAcademicGroupRepository(groupRepo);

        CompetitionRequest emptyTargeted = new CompetitionRequest(
                "Bad CTF", null, null, null, CompetitionStatus.DRAFT,
                false, false, List.of(), VisibilityScope.TARGETED, List.of(), List.of()
        );
        assertThrows(IllegalArgumentException.class, () -> competitionService.createCompetition(emptyTargeted));
    }

    @Test
    @DisplayName("Upcoming ACTIVE competitions targeted to Flow 1 + Group 2 or Group 2 only are hidden from Group 1")
    void testUpcomingTargetedCompetitionHiddenFromOtherGroupInSameFlow() {
        UUID flow1Id = UUID.randomUUID();
        UUID group1Id = UUID.randomUUID();
        UUID group2Id = UUID.randomUUID();

        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Поток 1").academicYear("2026").build();
        AcademicGroup g1 = AcademicGroup.builder().id(group1Id).name("ГР-1").academicFlow(flow1).build();
        AcademicGroup g2 = AcademicGroup.builder().id(group2Id).name("ГР-2").academicFlow(flow1).build();

        Instant futureStart = Instant.now().plus(2, ChronoUnit.HOURS);
        Instant futureEnd = Instant.now().plus(5, ChronoUnit.HOURS);

        Competition compAll = Competition.builder()
                .id(UUID.randomUUID())
                .title("Upcoming All CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(futureStart)
                .endDate(futureEnd)
                .visibilityScope(VisibilityScope.ALL)
                .build();
        Competition compGroup1 = Competition.builder()
                .id(UUID.randomUUID())
                .title("Upcoming G1 CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(futureStart)
                .endDate(futureEnd)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g1)))
                .build();
        Competition compFlow1AndGroup2 = Competition.builder()
                .id(UUID.randomUUID())
                .title("Upcoming Flow1+G2 CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(futureStart)
                .endDate(futureEnd)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetFlows(new LinkedHashSet<>(List.of(flow1)))
                .targetGroups(new LinkedHashSet<>(List.of(g2)))
                .build();
        Competition compGroup2Only = Competition.builder()
                .id(UUID.randomUUID())
                .title("Upcoming G2 Only CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(futureStart)
                .endDate(futureEnd)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g2)))
                .build();

        UUID student1UserId = UUID.randomUUID();
        User student1User = User.builder().id(student1UserId).role(Role.STUDENT).build();
        Student student1 = Student.builder()
                .id(UUID.randomUUID())
                .userId(student1UserId)
                .academicGroup(g1)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(student1UserId)).thenReturn(Optional.of(student1));
        when(competitionRepository.findAll()).thenReturn(List.of(compAll, compGroup1, compFlow1AndGroup2, compGroup2Only));
        when(competitionRepository.findById(compFlow1AndGroup2.getId())).thenReturn(Optional.of(compFlow1AndGroup2));

        List<CompetitionResponse> visible = competitionService.getCompetitionsForUser(student1User, false);
        assertEquals(2, visible.size());
        assertTrue(visible.stream().anyMatch(c -> c.id().equals(compAll.getId())));
        assertTrue(visible.stream().anyMatch(c -> c.id().equals(compGroup1.getId())));
        assertFalse(visible.stream().anyMatch(c -> c.id().equals(compFlow1AndGroup2.getId())));
        assertFalse(visible.stream().anyMatch(c -> c.id().equals(compGroup2Only.getId())));

        assertThrows(AccessDeniedException.class,
                () -> competitionService.getCompetitionByIdForUser(compFlow1AndGroup2.getId(), student1User));
    }

    @Test
    @DisplayName("createCompetition atomically links tasks when taskIds are provided")
    void createCompetitionLinksTasksAtomically() {
        UUID taskId = UUID.randomUUID();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");

        when(ctfTaskRepository.findAllById(List.of(taskId))).thenReturn(List.of(task));
        when(competitionRepository.save(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });

        CompetitionRequest request = new CompetitionRequest(
                "Atomic CTF",
                "desc",
                null,
                null,
                CompetitionStatus.DRAFT,
                false,
                false,
                List.of(),
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                List.of(taskId)
        );

        CompetitionResponse response = competitionService.createCompetition(request);
        assertEquals(1, response.tasks().size());
        assertEquals(taskId, response.tasks().get(0).id());
        verify(ctfTaskRepository).findAllById(List.of(taskId));
    }

    @Test
    @DisplayName("updateCompetition preserves existing tasks when taskIds is null and replaces when provided")
    void updateCompetitionHandlesTaskIds() {
        UUID compId = UUID.randomUUID();
        UUID oldTaskId = UUID.randomUUID();
        UUID newTaskId = UUID.randomUUID();
        CtfTask oldTask = new CtfTask();
        oldTask.setId(oldTaskId);
        oldTask.setTitle("Old Task");
        CtfTask newTask = new CtfTask();
        newTask.setId(newTaskId);
        newTask.setTitle("New Task");

        Competition existing = Competition.builder()
                .id(compId)
                .title("Initial")
                .status(CompetitionStatus.DRAFT)
                .tasks(new LinkedHashSet<>(List.of(oldTask)))
                .build();

        when(competitionRepository.findById(compId)).thenReturn(Optional.of(existing));
        when(competitionRepository.save(any(Competition.class))).thenAnswer(inv -> inv.getArgument(0));
        when(ctfTaskRepository.findAllById(List.of(newTaskId))).thenReturn(List.of(newTask));

        CompetitionRequest preserveRequest = new CompetitionRequest(
                "Renamed",
                "desc",
                null,
                null,
                CompetitionStatus.DRAFT,
                false,
                false,
                List.of(),
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                null
        );
        CompetitionResponse preserved = competitionService.updateCompetition(compId, preserveRequest);
        assertEquals(1, preserved.tasks().size());
        assertEquals(oldTaskId, preserved.tasks().get(0).id());

        CompetitionRequest replaceRequest = new CompetitionRequest(
                "Replaced",
                "desc",
                null,
                null,
                CompetitionStatus.DRAFT,
                false,
                false,
                List.of(),
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                List.of(newTaskId)
        );
        CompetitionResponse replaced = competitionService.updateCompetition(compId, replaceRequest);
        assertEquals(1, replaced.tasks().size());
        assertEquals(newTaskId, replaced.tasks().get(0).id());
    }

    @Test
    @DisplayName("createCompetition and updateCompetition persist testMode flag")
    void testCreateAndUpdatePersistTestMode() {
        UUID compId = UUID.randomUUID();
        when(competitionRepository.save(any(Competition.class))).thenAnswer(inv -> {
            Competition saved = inv.getArgument(0);
            if (saved.getId() == null) {
                saved.setId(compId);
            }
            return saved;
        });

        CompetitionRequest createReq = new CompetitionRequest(
                "Practice CTF",
                "Unrated",
                null,
                null,
                CompetitionStatus.ACTIVE,
                false,
                false,
                List.of(),
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                true
        );
        CompetitionResponse created = competitionService.createCompetition(createReq);
        assertTrue(created.testMode());

        Competition stored = Competition.builder()
                .id(compId)
                .title("Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .build();
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(stored));

        CompetitionRequest updateReq = new CompetitionRequest(
                "Rated CTF",
                "Now rated",
                null,
                null,
                CompetitionStatus.ACTIVE,
                false,
                false,
                List.of(),
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                false
        );
        CompetitionResponse updated = competitionService.updateCompetition(compId, updateReq);
        assertFalse(updated.testMode());
    }

    @Test
    @DisplayName("enrichCompetitionsWithSolveStats isolates solves between testMode and rated competitions sharing a task")
    void testSolveStatsIsolatedByCompetition() {
        AttemptRepository attemptRepository = mock(AttemptRepository.class);
        competitionService.setAttemptRepository(attemptRepository);

        UUID testCompId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();
        UUID studentUserId = UUID.randomUUID();
        CtfTask sharedTask = new CtfTask();
        sharedTask.setId(UUID.randomUUID());
        sharedTask.setTitle("Shared");
        sharedTask.setFirstBloodOnly(true);
        sharedTask.setPool("MAIN");

        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Test CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .tasks(new LinkedHashSet<>(List.of(sharedTask)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .tasks(new LinkedHashSet<>(List.of(sharedTask)))
                .build();

        User student = User.builder().id(studentUserId).role(Role.STUDENT).build();
        Student activeProfile = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUserId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(studentUserId)).thenReturn(Optional.of(activeProfile));
        when(competitionRepository.findAll()).thenReturn(List.of(testComp, ratedComp));
        when(attemptRepository.countCorrectAttemptsByCompetitionIdAndTaskIdIn(List.of(sharedTask.getId())))
                .thenReturn(List.<Object[]>of(new Object[] { testCompId, sharedTask.getId(), 2L }));

        List<CompetitionResponse> comps = competitionService.getCompetitionsForUser(student);
        CompetitionResponse testResp = comps.stream().filter(c -> testCompId.equals(c.id())).findFirst().orElseThrow();
        CompetitionResponse ratedResp = comps.stream().filter(c -> ratedCompId.equals(c.id())).findFirst().orElseThrow();

        assertEquals(2L, testResp.tasks().get(0).solvedCount());
        assertTrue(testResp.tasks().get(0).firstBloodTaken());
        assertEquals(0L, ratedResp.tasks().get(0).solvedCount());
        assertFalse(ratedResp.tasks().get(0).firstBloodTaken());
    }

    @Test
    @DisplayName("cloneCompetition creates DRAFT copy with suffix, audience scope, flags, and linked tasks")
    void cloneCompetitionCreatesDraftCopy() {
        UUID sourceId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID hiddenId = UUID.randomUUID();

        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");
        task.setPool("MAIN");

        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Flow A").build();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("Group B").build();

        Competition source = Competition.builder()
                .id(sourceId)
                .title("Spring CTF")
                .description("Rules & description")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.parse("2026-04-01T10:00:00Z"))
                .endDate(Instant.parse("2026-04-02T10:00:00Z"))
                .sumTestPoints(true)
                .leaderboardHidden(true)
                .testMode(true)
                .hiddenStudentIds(new java.util.ArrayList<>(List.of(hiddenId)))
                .visibilityScope(VisibilityScope.TARGETED)
                .targetFlows(new LinkedHashSet<>(List.of(flow)))
                .targetGroups(new LinkedHashSet<>(List.of(group)))
                .tasks(new LinkedHashSet<>(List.of(task)))
                .build();

        when(competitionRepository.findById(sourceId)).thenReturn(Optional.of(source));
        when(competitionRepository.save(any(Competition.class))).thenAnswer(inv -> {
            Competition c = inv.getArgument(0);
            c.setId(UUID.randomUUID());
            return c;
        });

        CompetitionResponse copy = competitionService.cloneCompetition(sourceId);

        assertEquals("Spring CTF (копия)", copy.title());
        assertEquals("Rules & description", copy.description());
        assertEquals(CompetitionStatus.DRAFT, copy.status());
        assertTrue(copy.sumTestPoints());
        assertTrue(copy.leaderboardHidden());
        assertTrue(copy.testMode());
        assertEquals(List.of(hiddenId), copy.hiddenStudentIds());
        assertEquals(VisibilityScope.TARGETED, copy.visibilityScope());
        assertEquals(List.of(flowId), copy.targetFlowIds());
        assertEquals(List.of(groupId), copy.targetGroupIds());
        assertEquals(List.of(taskId), copy.taskIds());
        assertFalse(sourceId.equals(copy.id()));
    }

    @Test
    @DisplayName("Hides tasks and sets accessLocked/requiredTests for student until prerequisite test is passed")
    void testRequiredTestAccessGatingForStudentAndAdmin() {
        UUID compId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID reqTestId = UUID.randomUUID();

        TestRepository testRepo = mock(TestRepository.class);
        com.arcx.ctfplatform.tests.repository.QuizAttemptRepository qaRepo =
                mock(com.arcx.ctfplatform.tests.repository.QuizAttemptRepository.class);
        competitionService.setTestRepository(testRepo);
        competitionService.setQuizAttemptRepository(qaRepo);

        CtfTask task = new CtfTask();
        task.setId(UUID.randomUUID());
        task.setTitle("Locked Task");
        task.setPool("MAIN");

        Competition comp = Competition.builder()
                .id(compId)
                .title("Gated CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(reqTestId)
                .competitionId(compId)
                .title("Entry Test")
                .status(com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .build();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        User adminUser = User.builder().id(UUID.randomUUID()).role(Role.ADMIN).build();
        Student profile = Student.builder().id(studentId).userId(userId).status(StudentStatus.ACTIVE).build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(profile));
        when(competitionRepository.findAll()).thenReturn(List.of(comp));
        when(competitionRepository.findById(compId)).thenReturn(Optional.of(comp));
        when(testRepo.findAllByStatus(com.arcx.ctfplatform.tests.entity.TestStatus.PUBLISHED))
                .thenReturn(List.of(reqTest));
        when(qaRepo.findAllByStudentId(studentId)).thenReturn(List.of());

        List<CompetitionResponse> lockedList = competitionService.getCompetitionsForUser(studentUser, true);
        assertTrue(lockedList.get(0).accessLocked());
        assertTrue(lockedList.get(0).tasks().isEmpty());
        assertTrue(lockedList.get(0).taskIds().isEmpty());
        assertEquals(1, lockedList.get(0).tasksCount());
        assertEquals(1, lockedList.get(0).requiredTests().size());
        assertEquals("NOT_STARTED", lockedList.get(0).requiredTests().get(0).attemptStatus());

        List<CompetitionResponse> lockedSummary = competitionService.getCompetitionsForUser(studentUser, false);
        assertTrue(lockedSummary.get(0).accessLocked());
        assertEquals(1, lockedSummary.get(0).requiredTests().size());

        CompetitionResponse lockedById = competitionService.getCompetitionByIdForUser(compId, studentUser);
        assertTrue(lockedById.accessLocked());
        assertTrue(lockedById.tasks().isEmpty());
        assertEquals(1, lockedById.tasksCount());

        CompetitionResponse adminView = competitionService.getCompetitionByIdForUser(compId, adminUser);
        assertFalse(adminView.accessLocked());
        assertEquals(1, adminView.tasks().size());

        when(qaRepo.findAllByStudentId(studentId)).thenReturn(List.of(
                com.arcx.ctfplatform.tests.entity.QuizAttempt.builder()
                        .quizId(reqTestId)
                        .studentId(studentId)
                        .status(com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED)
                        .score(55.0)
                        .build()
        ));

        CompetitionResponse unlockedView = competitionService.getCompetitionByIdForUser(compId, studentUser);
        assertFalse(unlockedView.accessLocked());
        assertEquals(1, unlockedView.tasks().size());
        assertTrue(unlockedView.requiredTests().get(0).passed());
    }
}
