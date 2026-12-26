package com.arcx.ctfplatform.attempts.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.dto.ChallengeSubmitResponse;
import com.arcx.ctfplatform.attempts.dto.FlagRateLimitStatusDto;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.exception.FlagRateLimitException;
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

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        attemptService.submitFlag(userId, taskId, "CTF{flag}");

        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertNull(captor.getValue().getCompetitionId());
    }

    @Test
    @DisplayName("submitFlag throws FlagRateLimitException with Retry-After and remaining counts when per-minute limit is reached")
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

        Instant now = Instant.now();
        List<Attempt> fiveWrong = List.of(
                wrongAttempt(now.minusSeconds(40)),
                wrongAttempt(now.minusSeconds(35)),
                wrongAttempt(now.minusSeconds(25)),
                wrongAttempt(now.minusSeconds(15)),
                wrongAttempt(now.minusSeconds(5))
        );

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(fiveWrong);

        FlagRateLimitException ex = assertThrows(
                FlagRateLimitException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{wrong}")
        );

        assertEquals("Too many wrong attempts. Please wait before trying again.", ex.getMessage());
        assertEquals(0, ex.getRateLimitStatus().remainingAttemptsMinute());
        assertEquals(5, ex.getRateLimitStatus().maxAttemptsMinute());
        assertEquals(20, ex.getRateLimitStatus().remainingAttemptsHour());
        assertEquals(25, ex.getRateLimitStatus().maxAttemptsHour());
        assertTrue(ex.getRateLimitStatus().retryAfterSeconds() >= 18 && ex.getRateLimitStatus().retryAfterSeconds() <= 22);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag throws FlagRateLimitException when per-hour wrong attempt limit is reached")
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

        Instant now = Instant.now();
        List<Attempt> tenOldWrong = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            tenOldWrong.add(wrongAttempt(now.minusSeconds(3000 - i * 120L)));
        }

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(tenOldWrong);

        FlagRateLimitException ex = assertThrows(
                FlagRateLimitException.class,
                () -> customAttemptService.submitFlag(userId, taskId, "CTF{wrong}")
        );

        assertEquals("Hourly wrong flag attempt limit reached. Please try again later.", ex.getMessage());
        assertEquals(3, ex.getRateLimitStatus().remainingAttemptsMinute());
        assertEquals(0, ex.getRateLimitStatus().remainingAttemptsHour());
        assertEquals(10, ex.getRateLimitStatus().maxAttemptsHour());
        assertTrue(ex.getRateLimitStatus().retryAfterSeconds() >= 595 && ex.getRateLimitStatus().retryAfterSeconds() <= 605);
        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag wrong attempt decrements remaining counts in response rateLimit")
    void testSubmitFlagWrongAttemptReturnsUpdatedRateLimit() {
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

        Instant now = Instant.now();
        List<Attempt> fourWrong = List.of(
                wrongAttempt(now.minusSeconds(30)),
                wrongAttempt(now.minusSeconds(20)),
                wrongAttempt(now.minusSeconds(10)),
                wrongAttempt(now.minusSeconds(5))
        );

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true)).thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(fourWrong);

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{wrong}");

        assertEquals(false, response.isCorrect());
        assertEquals(0, response.rateLimit().remainingAttemptsMinute());
        assertEquals(20, response.rateLimit().remainingAttemptsHour());
        assertTrue(response.rateLimit().retryAfterSeconds() >= 28 && response.rateLimit().retryAfterSeconds() <= 32);
    }

    @Test
    @DisplayName("getFlagRateLimitStatus returns exact remaining counts and retryAfterSeconds")
    void testGetFlagRateLimitStatus() {
        Student student = activeStudent();
        Instant now = Instant.now();
        List<Attempt> twoWrong = List.of(
                wrongAttempt(now.minusSeconds(200)),
                wrongAttempt(now.minusSeconds(10))
        );

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.existsById(taskId)).thenReturn(true);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(twoWrong);

        FlagRateLimitStatusDto status = attemptService.getFlagRateLimitStatus(userId, taskId);

        assertEquals(4, status.remainingAttemptsMinute());
        assertEquals(5, status.maxAttemptsMinute());
        assertEquals(23, status.remainingAttemptsHour());
        assertEquals(25, status.maxAttemptsHour());
        assertEquals(0L, status.retryAfterSeconds());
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        assertEquals(100, response.pointsAdded());
        assertTrue(response.message().contains("Тестовое CTF"));
        assertTrue(response.message().contains("не идёт в рейтинг"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(testCompId, captor.getValue().getCompetitionId());
        verify(leaderboardService, never()).broadcastFirstBlood(any(), any(), any());
        verify(leaderboardService, never()).broadcastFirstBlood(any(), any(), any(), any());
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}");

        assertTrue(response.isCorrect());
        assertTrue(response.message().contains("Начислено баллов: 100"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(ratedCompId, captor.getValue().getCompetitionId());
        verify(leaderboardService).broadcastFirstBlood(eq(taskId), eq(ratedCompId), eq("Student"), eq("Test Task"));
    }

    @Test
    @DisplayName("submitFlag with explicit testCompId saves attempt to testCompId and suppresses First Blood even when ratedComp is active")
    void testSubmitFlagWithExplicitTestCompetitionIdDoesNotCreditRatedCompetition() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testCompId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(ratedComp, testComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, testCompId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, testCompId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, testCompId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}", testCompId);

        assertTrue(response.isCorrect());
        assertEquals(100, response.pointsAdded());
        assertTrue(response.message().contains("Тестовое CTF"));
        assertTrue(response.message().contains("не идёт в рейтинг"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(testCompId, captor.getValue().getCompetitionId());
        verify(attemptRepository).existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, testCompId, true);
        verify(attemptRepository, never()).existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, ratedCompId, true);
        verify(leaderboardService, never()).broadcastFirstBlood(any(), any(), any());
        verify(leaderboardService, never()).broadcastFirstBlood(any(), any(), any(), any());
    }

    @Test
    @DisplayName("submitFlag with explicit ratedCompId succeeds and broadcasts First Blood even after task solved in testCompId")
    void testSubmitFlagWithExplicitRatedCompetitionIdAfterTestSolve() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID testCompId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Practice CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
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
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(eq(taskId), eq(studentId), any()))
                .thenReturn(List.of());
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        ChallengeSubmitResponse response = attemptService.submitFlag(userId, taskId, "CTF{flag}", ratedCompId);

        assertTrue(response.isCorrect());
        assertTrue(response.message().contains("Начислено баллов: 100"));
        ArgumentCaptor<Attempt> captor = ArgumentCaptor.forClass(Attempt.class);
        verify(attemptRepository).save(captor.capture());
        assertEquals(ratedCompId, captor.getValue().getCompetitionId());
        verify(leaderboardService).broadcastFirstBlood(eq(taskId), eq(ratedCompId), eq("Student"), eq("Test Task"));
    }

    @Test
    @DisplayName("submitFlag with explicit competitionId rejects missing, unlinked, inactive, or invisible competition without fallback")
    void testSubmitFlagWithExplicitCompetitionIdRejectsWithoutFallback() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID ratedCompId = UUID.randomUUID();
        UUID missingCompId = UUID.randomUUID();
        UUID unlinkedCompId = UUID.randomUUID();
        UUID inactiveCompId = UUID.randomUUID();
        UUID endedCompId = UUID.randomUUID();
        UUID invisibleCompId = UUID.randomUUID();

        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition unlinkedComp = Competition.builder()
                .id(unlinkedCompId)
                .title("Unlinked CTF")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>())
                .build();
        Competition inactiveComp = Competition.builder()
                .id(inactiveCompId)
                .title("Draft CTF")
                .status(CompetitionStatus.DRAFT)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition endedComp = Competition.builder()
                .id(endedCompId)
                .title("Ended CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(3, ChronoUnit.HOURS))
                .endDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition invisibleComp = Competition.builder()
                .id(invisibleCompId)
                .title("Other Group CTF")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>())
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(ratedComp, unlinkedComp, inactiveComp, endedComp, invisibleComp));

        IllegalArgumentException missingEx = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", missingCompId)
        );
        assertEquals("Competition not found", missingEx.getMessage());

        IllegalArgumentException unlinkedEx = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", unlinkedCompId)
        );
        assertEquals("Task is not associated with this competition", unlinkedEx.getMessage());

        IllegalArgumentException inactiveEx = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", inactiveCompId)
        );
        assertEquals("Competition is not active", inactiveEx.getMessage());

        IllegalArgumentException endedEx = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", endedCompId)
        );
        assertEquals("Competition is not active", endedEx.getMessage());

        IllegalArgumentException invisibleEx = assertThrows(
                IllegalArgumentException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", invisibleCompId)
        );
        assertEquals("Task is not available", invisibleEx.getMessage());

        verify(attemptRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitFlag denies access when competition requires unpassed prerequisite test")
    void testSubmitFlagDeniedForLockedCompetition() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID compId = UUID.randomUUID();
        UUID reqTestId = UUID.randomUUID();

        Competition gatedComp = Competition.builder()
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
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(gatedComp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());

        org.springframework.security.access.AccessDeniedException exNull = assertThrows(
                org.springframework.security.access.AccessDeniedException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}")
        );
        assertEquals("Competition access requires passing prerequisite tests", exNull.getMessage());

        org.springframework.security.access.AccessDeniedException exExplicit = assertThrows(
                org.springframework.security.access.AccessDeniedException.class,
                () -> attemptService.submitFlag(userId, taskId, "CTF{flag}", compId)
        );
        assertEquals("Competition access requires passing prerequisite tests", exExplicit.getMessage());
        verify(attemptRepository, never()).save(any());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(reqTestId).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(50.0).build()
        ));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, compId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, compId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdAndIsCorrectTrue(taskId, compId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(
                eq(taskId), eq(studentId), any())).thenReturn(List.of());
        when(attemptRepository.save(any(Attempt.class))).thenAnswer(inv -> inv.getArgument(0));

        ChallengeSubmitResponse res = attemptService.submitFlag(userId, taskId, "CTF{flag}", compId);
        assertTrue(res.isCorrect());
    }

    @Test
    @DisplayName("submitFlag still allows quiz-embedded task during active IN_PROGRESS attempt even if also in locked competition")
    void testSubmitFlagAllowsActiveQuizTaskEvenWhenCompetitionLocked() {
        Student student = activeStudent();
        CtfTask task = flagTask("MAIN");
        UUID compId = UUID.randomUUID();
        UUID reqTestId = UUID.randomUUID();

        Competition gatedComp = Competition.builder()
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
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .timeLimitMinutes(60)
                .tasks(List.of(task))
                .build();
        QuizAttempt inProgress = QuizAttempt.builder()
                .quizId(reqTestId)
                .studentId(studentId)
                .status(QuizAttemptStatus.IN_PROGRESS)
                .startedAt(Instant.now().minus(5, ChronoUnit.MINUTES))
                .build();

        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        when(ctfTaskRepository.findByIdWithLock(taskId)).thenReturn(Optional.of(task));
        when(competitionRepository.findAll()).thenReturn(List.of(gatedComp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(inProgress));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(reqTestId, studentId)).thenReturn(List.of(inProgress));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdIsNullAndIsCorrect(taskId, studentId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdIsNullAndIsCorrect(taskId, true)).thenReturn(0L);
        when(attemptRepository.existsByTaskIdAndCompetitionIdIsNullAndIsCorrectTrue(taskId)).thenReturn(false);
        when(attemptRepository.findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(
                eq(taskId), eq(studentId), any())).thenReturn(List.of());
        when(attemptRepository.save(any(Attempt.class))).thenAnswer(inv -> inv.getArgument(0));

        ChallengeSubmitResponse res = attemptService.submitFlag(userId, taskId, "CTF{flag}");
        assertTrue(res.isCorrect());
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

    private Attempt wrongAttempt(Instant submittedAt) {
        return Attempt.builder()
                .id(UUID.randomUUID())
                .taskId(taskId)
                .studentId(studentId)
                .isCorrect(false)
                .submittedAt(submittedAt)
                .build();
    }
}
