package com.arcx.ctfplatform.academic.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.arcx.ctfplatform.academic.dto.AdminProgressResponse;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AdminProgressServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock
    private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock
    private CompetitionRepository competitionRepository;

    private AdminProgressService adminProgressService;

    @BeforeEach
    void setUp() {
        adminProgressService = new AdminProgressService(
                studentRepository,
                userRepository,
                academicGroupRepository,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                competitionRepository
        );
    }

    @Test
    @DisplayName("Issue #28: AdminProgressService handles TEMP_MULTIPLIER, DOUBLE_COEFF value<=0 default=2, sumTestPoints, and DISQUALIFIED")
    void testUnifiedPromoCodesSumTestPointsAndDisqualified() {
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-22-1").build();

        UUID s1Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        Student s1 = Student.builder()
                .id(s1Id)
                .userId(u1Id)
                .lastName("Иванов")
                .firstName("Иван")
                .middleName("Иванович")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        UUID s2Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();
        Student s2 = Student.builder()
                .id(s2Id)
                .userId(u2Id)
                .firstName("")
                .lastName("")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        UUID disqId = UUID.randomUUID();
        UUID uDisqId = UUID.randomUUID();
        Student disq = Student.builder().id(disqId).userId(uDisqId).academicGroup(group).status(StudentStatus.DISQUALIFIED).build();

        UUID compId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(compId)
                .status(CompetitionStatus.ACTIVE)
                .sumTestPoints(true)
                .build();

        UUID quizId = UUID.randomUUID();
        var lectureQuiz = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(quizId)
                .competitionId(compId)
                .type(TestType.LECTURE)
                .status(TestStatus.PUBLISHED)
                .build();

        // s1: 100 CTF + 50 quiz = 150, DOUBLE_COEFF(value=0 -> default 2) => 300
        PromoCode doubleZero = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("DBL0")
                .modifierType(PromoModifierType.DOUBLE_COEFF)
                .value(java.math.BigDecimal.ZERO)
                .build();
        // s2: 100 CTF, TEMP_MULTIPLIER(value=3) => 300
        PromoCode tempMult = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("TMP3")
                .modifierType(PromoModifierType.TEMP_MULTIPLIER)
                .value(java.math.BigDecimal.valueOf(3))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2, disq));
        when(userRepository.findAll()).thenReturn(List.of(
                User.builder().id(u1Id).username("student1").build(),
                User.builder().id(u2Id).username("student2").build(),
                User.builder().id(uDisqId).username("disq").build()
        ));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s1Id).isCorrect(true).scoreAwarded(100).build(),
                Attempt.builder().studentId(s2Id).isCorrect(true).scoreAwarded(100).build(),
                Attempt.builder().studentId(disqId).isCorrect(true).scoreAwarded(500).build()
        ));
        when(testRepository.findAll()).thenReturn(List.of(lectureQuiz));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(
                QuizAttempt.builder().studentId(s1Id).quizId(quizId).status(QuizAttemptStatus.COMPLETED).score(50.0).build()
        ));
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of(
                PromoCodeClaim.builder().id(UUID.randomUUID()).studentId(s1Id).promoCode(doubleZero).build(),
                PromoCodeClaim.builder().id(UUID.randomUUID()).studentId(s2Id).promoCode(tempMult).build()
        ));
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<AdminProgressResponse> result = adminProgressService.getAdminProgress();
        assertThat(result).hasSize(3);

        AdminProgressResponse r1 = result.stream().filter(r -> r.studentId().equals(s1Id)).findFirst().orElseThrow();
        AdminProgressResponse r2 = result.stream().filter(r -> r.studentId().equals(s2Id)).findFirst().orElseThrow();
        AdminProgressResponse rDisq = result.stream().filter(r -> r.studentId().equals(disqId)).findFirst().orElseThrow();

        assertThat(r1.fullName()).isEqualTo("Иванов Иван Иванович");
        assertThat(r1.totalScore()).isEqualTo(300);
        assertThat(r1.solvedCount()).isEqualTo(1);
        assertThat(r2.fullName()).isEqualTo("student2");
        assertThat(r2.totalScore()).isEqualTo(300);
        assertThat(r2.solvedCount()).isEqualTo(1);
        assertThat(rDisq.totalScore()).isZero();
        assertThat(rDisq.solvedCount()).isZero();
    }

    @Test
    @DisplayName("Issues #49 & #57: excludes CONTROL_POINT quizzes, test-only tasks, completed-comp tasks/adjustments, and expired ACTIVE comps")
    void testControlPointAndCrossCompetitionIsolation() {
        java.time.Instant now = java.time.Instant.parse("2026-12-01T12:00:00Z");

        Competition expiredActive = Competition.builder()
                .id(UUID.randomUUID())
                .status(CompetitionStatus.ACTIVE)
                .endDate(java.time.Instant.parse("2026-11-01T00:00:00Z"))
                .build();
        assertThat(StudentScoreCalculator.selectActiveCompetition(List.of(expiredActive), now)).isNull();

        UUID sId = UUID.randomUUID();
        Student student = Student.builder().id(sId).status(StudentStatus.ACTIVE).build();

        com.arcx.ctfplatform.challenges.entity.CtfTask activeTask = new com.arcx.ctfplatform.challenges.entity.CtfTask();
        activeTask.setId(UUID.randomUUID());
        activeTask.setPool("MAIN");

        com.arcx.ctfplatform.challenges.entity.CtfTask oldCompTask = new com.arcx.ctfplatform.challenges.entity.CtfTask();
        oldCompTask.setId(UUID.randomUUID());
        oldCompTask.setPool("MAIN");

        com.arcx.ctfplatform.challenges.entity.CtfTask testOnlyTask = new com.arcx.ctfplatform.challenges.entity.CtfTask();
        testOnlyTask.setId(UUID.randomUUID());
        testOnlyTask.setPool("MAIN");

        UUID activeCompId = UUID.randomUUID();
        Competition activeComp = Competition.builder()
                .id(activeCompId)
                .status(CompetitionStatus.ACTIVE)
                .sumTestPoints(true)
                .tasks(java.util.Set.of(activeTask))
                .build();
        Competition completedComp = Competition.builder()
                .id(UUID.randomUUID())
                .status(CompetitionStatus.COMPLETED)
                .tasks(java.util.Set.of(oldCompTask))
                .build();

        UUID ktQuizId = UUID.randomUUID();
        var ktTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(ktQuizId)
                .competitionId(activeCompId)
                .type(TestType.CONTROL_POINT)
                .status(TestStatus.PUBLISHED)
                .tasks(List.of(testOnlyTask))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of());
        when(academicGroupRepository.findAll()).thenReturn(List.of());
        when(competitionRepository.findAll()).thenReturn(List.of(completedComp, activeComp));
        when(testRepository.findAll()).thenReturn(List.of(ktTest));
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(sId).taskId(activeTask.getId()).isCorrect(true).scoreAwarded(200).build(),
                Attempt.builder().studentId(sId).taskId(oldCompTask.getId()).isCorrect(true).scoreAwarded(300).build(),
                Attempt.builder().studentId(sId).taskId(testOnlyTask.getId()).isCorrect(true).scoreAwarded(150).build()
        ));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(
                QuizAttempt.builder().studentId(sId).quizId(ktQuizId).status(QuizAttemptStatus.COMPLETED).score(25.0).build()
        ));
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of(
                com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment.builder()
                        .studentId(sId).competitionId(completedComp.getId()).points(500).build(),
                com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment.builder()
                        .studentId(sId).competitionId(activeCompId).points(50).build()
        ));

        List<AdminProgressResponse> result = adminProgressService.getAdminProgress();
        assertThat(result).hasSize(1);
        // Summed across accessible non-DRAFT competitions: activeComp (200 + 50) + completedComp (300 + 500) = 1050; KT quiz & testOnlyTask excluded
        assertThat(result.get(0).totalScore()).isEqualTo(1050);
        assertThat(result.get(0).solvedCount()).isEqualTo(2);
        assertThat(result.get(0).attemptsCount()).isEqualTo(2);
    }

    @Test
    @DisplayName("Attempts linked to a deleted competition are excluded when no competitions exist or another competition reuses the task")
    void testDeletedCompetitionAttemptsExcludedEvenWhenTaskReused() {
        UUID sId = UUID.randomUUID();
        Student student = Student.builder().id(sId).status(StudentStatus.ACTIVE).build();

        UUID deletedCompId = UUID.randomUUID();
        UUID reusedTaskId = UUID.randomUUID();
        com.arcx.ctfplatform.challenges.entity.CtfTask reusedTask = new com.arcx.ctfplatform.challenges.entity.CtfTask();
        reusedTask.setId(reusedTaskId);
        reusedTask.setPool("MAIN");

        Attempt deletedCompAttempt = Attempt.builder()
                .studentId(sId)
                .taskId(reusedTaskId)
                .competitionId(deletedCompId)
                .isCorrect(true)
                .scoreAwarded(300)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of());
        when(academicGroupRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of(deletedCompAttempt));

        // Case 1: Deleted competition is gone and no competitions remain
        when(competitionRepository.findAll()).thenReturn(List.of());
        List<AdminProgressResponse> afterDeleteResult = adminProgressService.getAdminProgress();
        assertThat(afterDeleteResult).hasSize(1);
        assertThat(afterDeleteResult.get(0).totalScore()).isZero();
        assertThat(afterDeleteResult.get(0).solvedCount()).isZero();
        assertThat(afterDeleteResult.get(0).attemptsCount()).isZero();

        // Case 2: A different active competition C2 reuses the same taskId
        UUID newCompId = UUID.randomUUID();
        Competition newComp = Competition.builder()
                .id(newCompId)
                .status(CompetitionStatus.ACTIVE)
                .tasks(java.util.Set.of(reusedTask))
                .build();
        when(competitionRepository.findAll()).thenReturn(List.of(newComp));
        List<AdminProgressResponse> reusedTaskResult = adminProgressService.getAdminProgress();
        assertThat(reusedTaskResult).hasSize(1);
        assertThat(reusedTaskResult.get(0).totalScore()).isZero();
        assertThat(reusedTaskResult.get(0).solvedCount()).isZero();
        assertThat(reusedTaskResult.get(0).attemptsCount()).isZero();
    }
}
