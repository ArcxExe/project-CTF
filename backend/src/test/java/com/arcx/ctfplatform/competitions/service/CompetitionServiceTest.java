package com.arcx.ctfplatform.competitions.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
}
