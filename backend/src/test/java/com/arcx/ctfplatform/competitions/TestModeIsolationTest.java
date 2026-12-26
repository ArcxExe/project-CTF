package com.arcx.ctfplatform.competitions;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.AdminProgressService;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotteryConfigRepository;
import com.arcx.ctfplatform.lottery.repository.LotteryRewardRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentResponse;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.modifiers.service.AdminScoreAdjustmentService;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TestModeIsolationTest {

    @Test
    @DisplayName("StudentScoreCalculator.selectActiveRatedCompetition and buildTaskScope(null, ...) exclude testMode CTFs")
    void studentScoreCalculatorIgnoresTestMode() {
        Instant now = Instant.now();
        CtfTask testTask = task("test-task");
        CtfTask ratedTask = task("rated-task");

        Competition testComp = Competition.builder()
                .id(UUID.randomUUID())
                .title("Test CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .startDate(now.minus(1, ChronoUnit.HOURS))
                .endDate(now.plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(testTask)))
                .build();

        assertNull(StudentScoreCalculator.selectActiveRatedCompetition(List.of(testComp), now));

        StudentScoreCalculator.CompetitionTaskScope scopeOnlyTest =
                StudentScoreCalculator.buildTaskScope(null, List.of(testComp), List.of());
        assertFalse(scopeOnlyTest.isTaskIncluded(testTask.getId()));
        assertTrue(scopeOnlyTest.activeCompetitionIds().isEmpty());

        StudentScoreCalculator.CompetitionTaskScope scopeRowsOnlyTest =
                StudentScoreCalculator.buildTaskScope(
                        null,
                        List.of(testComp),
                        List.of(),
                        List.<Object[]>of(new Object[] { testComp.getId(), testTask.getId(), "MAIN" }),
                        List.of()
                );
        assertFalse(scopeRowsOnlyTest.isTaskIncluded(testTask.getId()));
        assertTrue(scopeRowsOnlyTest.activeCompetitionIds().isEmpty());

        Competition ratedComp = Competition.builder()
                .id(UUID.randomUUID())
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .startDate(now.minus(3, ChronoUnit.HOURS))
                .endDate(now.plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(ratedTask)))
                .build();

        Competition selected = StudentScoreCalculator.selectActiveRatedCompetition(List.of(testComp, ratedComp), now);
        assertEquals(ratedComp.getId(), selected.getId());
    }

    @Test
    @DisplayName("LeaderboardService excludes testMode from overall ranking but allows explicit test competition scoreboard")
    void leaderboardExcludesTestModeGlobally() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        LabScoreService labService = mock(LabScoreService.class);
        GradingService gradingService = mock(GradingService.class);
        AttemptRepository attemptRepo = mock(AttemptRepository.class);
        QuizAttemptRepository quizAttemptRepo = mock(QuizAttemptRepository.class);
        TestRepository testRepo = mock(TestRepository.class);
        PromoCodeRepository promoRepo = mock(PromoCodeRepository.class);
        PromoCodeClaimRepository claimRepo = mock(PromoCodeClaimRepository.class);
        ScoreAdjustmentRepository adjRepo = mock(ScoreAdjustmentRepository.class);
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);

        LeaderboardService service = new LeaderboardService(
                studentRepo, userRepo, labService, gradingService, attemptRepo, quizAttemptRepo,
                testRepo, promoRepo, claimRepo, adjRepo, compRepo, groupRepo
        );

        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("G1").ctfNorm(40).build();
        UUID userId = UUID.randomUUID();
        User user = User.builder().id(userId).username("student1").role(Role.STUDENT).build();
        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId).userId(userId).academicGroup(group).status(StudentStatus.ACTIVE)
                .build();

        CtfTask testTask = task("test-task");
        Competition testComp = Competition.builder()
                .id(UUID.randomUUID()).title("Practice CTF").status(CompetitionStatus.ACTIVE).testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(testTask)))
                .build();

        Attempt testAttempt = Attempt.builder()
                .id(UUID.randomUUID()).studentId(studentId).taskId(testTask.getId())
                .competitionId(testComp.getId()).isCorrect(true).scoreAwarded(30)
                .submittedAt(Instant.now())
                .build();
        ScoreAdjustment testAdj = ScoreAdjustment.builder()
                .id(UUID.randomUUID()).studentId(studentId).competitionId(testComp.getId()).points(15)
                .reason("test win").createdAt(Instant.now())
                .build();

        when(studentRepo.findAll()).thenReturn(List.of(student));
        when(userRepo.findAll()).thenReturn(List.of(user));
        when(groupRepo.findAll()).thenReturn(List.of(group));
        when(compRepo.findAll()).thenReturn(List.of(testComp));
        when(compRepo.findAllCompetitionTaskPools()).thenReturn(List.<Object[]>of(
                new Object[] { testComp.getId(), testTask.getId(), "MAIN" }
        ));
        when(compRepo.findAllCompetitionFlowIds()).thenReturn(List.of());
        when(compRepo.findAllCompetitionGroupIds()).thenReturn(List.of());
        when(attemptRepo.findAll()).thenReturn(List.of(testAttempt));
        when(quizAttemptRepo.findAll()).thenReturn(List.of());
        when(testRepo.findAll()).thenReturn(List.of());
        when(testRepo.findAllTestTaskIds()).thenReturn(List.of());
        when(claimRepo.findAllWithPromoCode()).thenReturn(List.of());
        when(adjRepo.findAll()).thenReturn(List.of(testAdj));
        when(labService.getLabSummariesForStudents(any())).thenReturn(Map.of());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.empty());

        var overall = service.getLeaderboardSnapshot(null, null, null);
        assertEquals(1, overall.size());
        assertEquals(0, overall.get(0).ctfScore());
        assertEquals(0, overall.get(0).solvedCount());

        var testBoard = service.getLeaderboardSnapshot(null, null, testComp.getId());
        assertEquals(1, testBoard.size());
        assertEquals(45, testBoard.get(0).ctfScore());
        assertEquals(1, testBoard.get(0).solvedCount());
    }

    @Test
    @DisplayName("Gradebook, AdminProgress, AdminScoreAdjustment, and LotteryService ignore testMode CTFs")
    void gradebookProgressBalanceAndLotteryExcludeTestMode() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        StudentLabRepository studentLabRepo = mock(StudentLabRepository.class);
        LabScoreRepository labScoreRepo = mock(LabScoreRepository.class);
        LabScoreService labService = mock(LabScoreService.class);
        GradingService gradingService = mock(GradingService.class);
        AttemptRepository attemptRepo = mock(AttemptRepository.class);
        QuizAttemptRepository quizAttemptRepo = mock(QuizAttemptRepository.class);
        TestRepository testRepo = mock(TestRepository.class);
        PromoCodeClaimRepository claimRepo = mock(PromoCodeClaimRepository.class);
        ScoreAdjustmentRepository adjRepo = mock(ScoreAdjustmentRepository.class);
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        LeaderboardService leaderboardService = mock(LeaderboardService.class);

        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("G1").ctfNorm(40).build();
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId).userId(userId).academicGroup(group).status(StudentStatus.ACTIVE)
                .build();
        User user = User.builder().id(userId).username("student1").role(Role.STUDENT).build();

        CtfTask testTask = task("test-task");
        Competition testComp = Competition.builder()
                .id(UUID.randomUUID()).title("Practice CTF").status(CompetitionStatus.ACTIVE).testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(testTask)))
                .build();

        Attempt testAttempt = Attempt.builder()
                .id(UUID.randomUUID()).studentId(studentId).taskId(testTask.getId())
                .competitionId(testComp.getId()).isCorrect(true).scoreAwarded(30)
                .submittedAt(Instant.now())
                .build();
        ScoreAdjustment testAdj = ScoreAdjustment.builder()
                .id(UUID.randomUUID()).studentId(studentId).competitionId(testComp.getId()).points(20)
                .reason("test adj").createdAt(Instant.now())
                .build();

        when(studentRepo.findAll()).thenReturn(List.of(student));
        when(studentRepo.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(userRepo.findAll()).thenReturn(List.of(user));
        when(groupRepo.findAll()).thenReturn(List.of(group));
        when(groupRepo.findById(groupId)).thenReturn(Optional.of(group));
        when(compRepo.findAll()).thenReturn(List.of(testComp));
        when(compRepo.findAllCompetitionTaskPools()).thenReturn(List.<Object[]>of(
                new Object[] { testComp.getId(), testTask.getId(), "MAIN" }
        ));
        when(attemptRepo.findAll()).thenReturn(List.of(testAttempt));
        when(attemptRepo.findAllByStudentId(studentId)).thenReturn(List.of(testAttempt));
        when(quizAttemptRepo.findAll()).thenReturn(List.of());
        when(quizAttemptRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(testRepo.findAll()).thenReturn(List.of());
        when(testRepo.findAllTestTaskIds()).thenReturn(List.of());
        when(claimRepo.findAllWithPromoCode()).thenReturn(List.of());
        when(claimRepo.findAllByStudentIdWithPromoCode(studentId)).thenReturn(List.of());
        when(adjRepo.findAll()).thenReturn(List.of(testAdj));
        when(adjRepo.findAllByStudentId(studentId)).thenReturn(List.of(testAdj));
        when(studentLabRepo.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(labService.getLabSummariesForStudents(any())).thenReturn(Map.of());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.empty());

        GradebookService gradebookService = new GradebookService(
                studentRepo, groupRepo, studentLabRepo, labService, gradingService,
                attemptRepo, quizAttemptRepo, testRepo, claimRepo, adjRepo, userRepo, leaderboardService
        );
        gradebookService.setCompetitionRepository(compRepo);
        List<GradebookRowDto> gbRows = gradebookService.getGradebook(null, null);
        assertEquals(1, gbRows.size());
        assertEquals(0, gbRows.get(0).ctfScore());

        AdminProgressService progressService = new AdminProgressService(
                studentRepo, userRepo, groupRepo, attemptRepo, quizAttemptRepo, testRepo, claimRepo, adjRepo, compRepo
        );
        var progressRows = progressService.getAdminProgress();
        assertEquals(1, progressRows.size());
        assertEquals(0, progressRows.get(0).totalScore());
        assertEquals(0, progressRows.get(0).solvedCount());

        AdminScoreAdjustmentService adjService = new AdminScoreAdjustmentService(
                adjRepo, studentRepo, groupRepo, compRepo, attemptRepo, quizAttemptRepo, testRepo, claimRepo,
                new ScoreAdjustmentResponse.Mapper(studentRepo, userRepo, compRepo)
        );
        var balance = adjService.getStudentBalance(studentId, null);
        assertEquals(0, balance.actualBalance());
        assertEquals(0, balance.displayedBalance());
        assertEquals(0, balance.adjustmentsSum());

        TimeProvider clock = mock(TimeProvider.class);
        when(clock.now()).thenAnswer(inv -> Instant.now());
        LotteryService lotteryService = new LotteryService(
                mock(LotteryConfigRepository.class),
                mock(LotteryRewardRepository.class),
                mock(LotterySpinRepository.class),
                studentRepo,
                userRepo,
                groupRepo,
                studentLabRepo,
                labScoreRepo,
                labService,
                attemptRepo,
                quizAttemptRepo,
                testRepo,
                claimRepo,
                adjRepo,
                leaderboardService,
                clock,
                mock(BlackjackRoundRepository.class),
                mock(CrashRoundRepository.class)
        );
        lotteryService.setCompetitionRepository(compRepo);
        LotteryService.CtfContext ctfCtx = lotteryService.computeCtfContext(student);
        assertEquals(0, ctfCtx.ctfScore());
        assertNull(ctfCtx.activeCompId());
    }

    @Test
    @DisplayName("Shared task solved only in testMode CTF never leaks into rated CTF leaderboard, gradebook, progress, balance, or lottery")
    void sharedTaskSolvedInTestModeNeverLeaksIntoRatedCompetition() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        StudentLabRepository studentLabRepo = mock(StudentLabRepository.class);
        LabScoreRepository labScoreRepo = mock(LabScoreRepository.class);
        LabScoreService labService = mock(LabScoreService.class);
        GradingService gradingService = mock(GradingService.class);
        AttemptRepository attemptRepo = mock(AttemptRepository.class);
        QuizAttemptRepository quizAttemptRepo = mock(QuizAttemptRepository.class);
        TestRepository testRepo = mock(TestRepository.class);
        PromoCodeRepository promoRepo = mock(PromoCodeRepository.class);
        PromoCodeClaimRepository claimRepo = mock(PromoCodeClaimRepository.class);
        ScoreAdjustmentRepository adjRepo = mock(ScoreAdjustmentRepository.class);
        CompetitionRepository compRepo = mock(CompetitionRepository.class);

        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("G1").ctfNorm(40).build();
        UUID userId = UUID.randomUUID();
        User user = User.builder().id(userId).username("student1").role(Role.STUDENT).build();
        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId).userId(userId).academicGroup(group).status(StudentStatus.ACTIVE)
                .build();

        CtfTask sharedTask = task("shared-task");
        Competition testComp = Competition.builder()
                .id(UUID.randomUUID()).title("Practice CTF").status(CompetitionStatus.ACTIVE).testMode(true)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(sharedTask)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(UUID.randomUUID()).title("Rated CTF").status(CompetitionStatus.ACTIVE).testMode(false)
                .startDate(Instant.now().minus(2, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(sharedTask)))
                .build();

        Attempt testAttempt = Attempt.builder()
                .id(UUID.randomUUID()).studentId(studentId).taskId(sharedTask.getId())
                .competitionId(testComp.getId()).isCorrect(true).scoreAwarded(30)
                .submittedAt(Instant.now())
                .build();

        when(studentRepo.findAll()).thenReturn(List.of(student));
        when(studentRepo.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(userRepo.findAll()).thenReturn(List.of(user));
        when(groupRepo.findAll()).thenReturn(List.of(group));
        when(groupRepo.findById(groupId)).thenReturn(Optional.of(group));
        when(compRepo.findAll()).thenReturn(List.of(testComp, ratedComp));
        when(compRepo.findAllCompetitionTaskPools()).thenReturn(List.<Object[]>of(
                new Object[] { testComp.getId(), sharedTask.getId(), "MAIN" },
                new Object[] { ratedComp.getId(), sharedTask.getId(), "MAIN" }
        ));
        when(compRepo.findAllCompetitionFlowIds()).thenReturn(List.of());
        when(compRepo.findAllCompetitionGroupIds()).thenReturn(List.of());
        when(attemptRepo.findAll()).thenReturn(List.of(testAttempt));
        when(attemptRepo.findAllByStudentId(studentId)).thenReturn(List.of(testAttempt));
        when(quizAttemptRepo.findAll()).thenReturn(List.of());
        when(quizAttemptRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(testRepo.findAll()).thenReturn(List.of());
        when(testRepo.findAllTestTaskIds()).thenReturn(List.of());
        when(claimRepo.findAllWithPromoCode()).thenReturn(List.of());
        when(claimRepo.findAllByStudentIdWithPromoCode(studentId)).thenReturn(List.of());
        when(adjRepo.findAll()).thenReturn(List.of());
        when(adjRepo.findAllByStudentId(studentId)).thenReturn(List.of());
        when(studentLabRepo.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(labService.getLabSummariesForStudents(any())).thenReturn(Map.of());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.empty());

        LeaderboardService leaderboardService = new LeaderboardService(
                studentRepo, userRepo, labService, gradingService, attemptRepo, quizAttemptRepo,
                testRepo, promoRepo, claimRepo, adjRepo, compRepo, groupRepo
        );

        var overall = leaderboardService.getLeaderboardSnapshot(null, null, null);
        assertEquals(0, overall.get(0).ctfScore());
        assertEquals(0, overall.get(0).solvedCount());

        var ratedBoard = leaderboardService.getLeaderboardSnapshot(null, null, ratedComp.getId());
        assertEquals(0, ratedBoard.get(0).ctfScore());
        assertEquals(0, ratedBoard.get(0).solvedCount());

        var testBoard = leaderboardService.getLeaderboardSnapshot(null, null, testComp.getId());
        assertEquals(30, testBoard.get(0).ctfScore());
        assertEquals(1, testBoard.get(0).solvedCount());

        GradebookService gradebookService = new GradebookService(
                studentRepo, groupRepo, studentLabRepo, labService, gradingService,
                attemptRepo, quizAttemptRepo, testRepo, claimRepo, adjRepo, userRepo, leaderboardService
        );
        gradebookService.setCompetitionRepository(compRepo);
        assertEquals(0, gradebookService.getGradebook(null, null).get(0).ctfScore());

        AdminProgressService progressService = new AdminProgressService(
                studentRepo, userRepo, groupRepo, attemptRepo, quizAttemptRepo, testRepo, claimRepo, adjRepo, compRepo
        );
        var progressRow = progressService.getAdminProgress().get(0);
        assertEquals(0, progressRow.totalScore());
        assertEquals(0, progressRow.solvedCount());

        AdminScoreAdjustmentService adjService = new AdminScoreAdjustmentService(
                adjRepo, studentRepo, groupRepo, compRepo, attemptRepo, quizAttemptRepo, testRepo, claimRepo,
                new ScoreAdjustmentResponse.Mapper(studentRepo, userRepo, compRepo)
        );
        assertEquals(0, adjService.getStudentBalance(studentId, null).actualBalance());
        assertEquals(0, adjService.getStudentBalance(studentId, ratedComp.getId()).actualBalance());

        TimeProvider clock = mock(TimeProvider.class);
        when(clock.now()).thenAnswer(inv -> Instant.now());
        LotteryService lotteryService = new LotteryService(
                mock(LotteryConfigRepository.class),
                mock(LotteryRewardRepository.class),
                mock(LotterySpinRepository.class),
                studentRepo,
                userRepo,
                groupRepo,
                studentLabRepo,
                labScoreRepo,
                labService,
                attemptRepo,
                quizAttemptRepo,
                testRepo,
                claimRepo,
                adjRepo,
                leaderboardService,
                clock,
                mock(BlackjackRoundRepository.class),
                mock(CrashRoundRepository.class)
        );
        lotteryService.setCompetitionRepository(compRepo);
        LotteryService.CtfContext ctfCtx = lotteryService.computeCtfContext(student);
        assertEquals(0, ctfCtx.ctfScore());
        assertEquals(ratedComp.getId(), ctfCtx.activeCompId());
    }

    private static CtfTask task(String title) {
        CtfTask t = new CtfTask();
        t.setId(UUID.randomUUID());
        t.setTitle(title);
        t.setPool("MAIN");
        t.setBaseScore(30);
        t.setMaxScore(30);
        return t;
    }
}
