package com.arcx.ctfplatform.attempts.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.dto.ChallengeSubmitResponse;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.entity.TaskType;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AttemptServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private CompetitionRepository competitionRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeaderboardService leaderboardService;
    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;

    private AttemptService attemptService;

    private final UUID userId = UUID.randomUUID();
    private final UUID studentId = UUID.randomUUID();
    private final UUID taskId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        attemptService = new AttemptService(
                studentRepository,
                ctfTaskRepository,
                attemptRepository,
                competitionRepository,
                userRepository,
                leaderboardService,
                testRepository,
                quizAttemptRepository
        );
    }

    @Test
    @DisplayName("submitFlag rejects RESERVE pool task")
    void testSubmitFlagRejectsReserveTask() {
        Student student = activeStudent();
        CtfTask reserveTask = flagTask("RESERVE");

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(reserveTask));

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}")
        );

        assertEquals("Task is not available", ex.getMessage());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag rejects task linked only to PUBLISHED test when student has no active QuizAttempt")
    void testSubmitFlagRequiresActiveQuizAttemptForTestTask() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(task))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of());

        IllegalStateException ex = assertThrows(
                IllegalStateException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}")
        );

        assertEquals("No active attempt found for this quiz", ex.getMessage());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag rejects task linked only to PUBLISHED test when QuizAttempt is expired")
    void testSubmitFlagRejectsExpiredQuizAttemptForTestTask() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(task))
                .build();
        QuizAttempt expiredAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(45, ChronoUnit.MINUTES))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(expiredAttempt));

        IllegalStateException ex = assertThrows(
                IllegalStateException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}")
        );

        assertEquals("Quiz time limit exceeded", ex.getMessage());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag allows task linked to PUBLISHED test when student has active non-expired QuizAttempt")
    void testSubmitFlagAllowsActiveNonExpiredQuizAttemptForTestTask() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(task))
                .build();
        QuizAttempt activeAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(30, ChronoUnit.MINUTES).minusSeconds(45))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(activeAttempt));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdIsNullAndIsCorrect(taskId, studentId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdIsNullAndIsCorrect(taskId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdIsNullAndIsCorrectTrue(taskId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L);
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        assertEquals(taskId, response.challengeId());
        assertEquals(100, response.pointsAdded());
        assertTrue(response.message().contains("100"));
        verify(attemptRepository).save(any(Attempt.class));
        verify(leaderboardService).broadcastFirstBlood(eq(taskId), eq("Student"), eq("Test Task"));
    }

    @Test
    @DisplayName("submitFlag in active competition stores competitionId on saved Attempt")
    void testSubmitFlagRecordsCompetitionId() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID compId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(compId)
                .title("Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L);
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(compId, captor.getValue().getCompetitionId());
    }

    @Test
    @DisplayName("submitFlag for task linked only to PUBLISHED test stores null competitionId")
    void testSubmitFlagForTestTaskStoresNullCompetitionId() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(task))
                .build();
        QuizAttempt activeAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(5, ChronoUnit.MINUTES))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(activeAttempt));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdIsNullAndIsCorrect(taskId, studentId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdIsNullAndIsCorrect(taskId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdIsNullAndIsCorrectTrue(taskId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L);
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        attemptService.submitFlag(userId, taskId, "CTF{flag}");

        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertNull(captor.getValue().getCompetitionId());
    }

    @Test
    @DisplayName("submitFlag throws 429 TOO_MANY_REQUESTS when per-minute wrong attempt limit is reached")
    void testSubmitFlagEnforcesPerMinuteRateLimit() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID compId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(compId)
                .title("Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(5L);

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{wrong}")
        );

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, ex.getStatusCode());
        assertEquals("Too many wrong attempts. Please wait before trying again.", ex.getReason());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag throws 429 TOO_MANY_REQUESTS when per-hour wrong attempt limit is reached")
    void testSubmitFlagEnforcesPerHourRateLimit() {
        AttemptService customAttemptService = new AttemptService(
                studentRepository,
                ctfTaskRepository,
                attemptRepository,
                competitionRepository,
                userRepository,
                leaderboardService,
                testRepository,
                quizAttemptRepository,
                3,
                10
        );
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID compId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(compId)
                .title("Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L, 10L);

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> customAttemptService.submitFlag(userId, taskId, "CTF{wrong}")
        );

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, ex.getStatusCode());
        assertEquals("Hourly wrong flag attempt limit reached. Please try again later.", ex.getReason());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag in testMode competition saves attempt with unrated message and suppresses First Blood broadcast")
    void testSubmitFlagInTestModeCompetition() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(testComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, testCompId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, testCompId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, testCompId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L);

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        assertEquals(100, response.pointsAdded());
        assertTrue(response.message().contains("Тестовое CTF"));
        assertTrue(response.message().contains("не идёт в рейтинг"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(testCompId, captor.getValue().getCompetitionId());
        verify(leaderboardService, never()).broadcastFirstBlood(any(), any(), any());
    }

    @Test
    @DisplayName("submitFlag rejects duplicate solve inside the same testMode competition")
    void testSubmitFlagRejectsDuplicateSolveInSameTestCompetition() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(testComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, testCompId, true))
                .thenReturn(true);

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}")
        );

        assertEquals("Challenge already solved", ex.getMessage());
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag prefers active rated competition over active testMode competition for shared task")
    void testSubmitFlagPrefersRatedCompetitionOverTestMode() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testCompId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Newer Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(Instant.now().minus(10, ChronoUnit.MINUTES))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .startDate(Instant.now().minus(2, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(testComp, ratedComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, ratedCompId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, ratedCompId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, ratedCompId)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(eq(taskId), eq(studentId), any()))
                .thenReturn(0L);
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        assertTrue(response.message().contains("Начислено баллов: 100"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(ratedCompId, captor.getValue().getCompetitionId());
        verify(leaderboardService).broadcastFirstBlood(eq(taskId), eq("Student"), eq("Test Task"));
    }

    private Student activeStudent() {
        return Student.builder()
                .id(studentId)
                .userId(userId)
                .studentCode("STU-200")
                .status(StudentStatus.ACTIVE)
                .build();
    }

    private CtfTask flagTask(String pool) {
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Test Task");
        task.setTaskType(TaskType.FLAG);
        task.setFlag("CTF{flag}");
        task.setBaseScore(100);
        task.setMaxScore(100);
        task.setPool(pool);
        return task;
    }
}
