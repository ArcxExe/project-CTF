package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.lottery.dto.AdminForceApplyRequest;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryStateDto;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryToggleRequest;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryUpdateRequest;
import com.arcx.ctfplatform.lottery.dto.LotteryApplyTargetRequest;
import com.arcx.ctfplatform.lottery.dto.LotterySpinDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRewardInputDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinRequest;
import com.arcx.ctfplatform.lottery.dto.LotterySpinResultDto;
import com.arcx.ctfplatform.lottery.entity.LotteryConfig;
import com.arcx.ctfplatform.lottery.entity.LotteryReward;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.repository.LotteryConfigRepository;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotteryRewardRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LotteryServiceTest {

    @Mock private LotteryConfigRepository configRepository;
    @Mock private LotteryRewardRepository rewardRepository;
    @Mock private LotterySpinRepository spinRepository;
    @Mock private StudentRepository studentRepository;
    @Mock private UserRepository userRepository;
    @Mock private AcademicGroupRepository academicGroupRepository;
    @Mock private StudentLabRepository studentLabRepository;
    @Mock private LabScoreRepository labScoreRepository;
    @Mock private LabScoreService labScoreService;
    @Mock private AttemptRepository attemptRepository;
    @Mock private QuizAttemptRepository quizAttemptRepository;
    @Mock private TestRepository testRepository;
    @Mock private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock private LeaderboardService leaderboardService;
    @Mock private QuizQuestionRepository quizQuestionRepository;
    @Mock private CompetitionRepository competitionRepository;
    @Mock private AuditService auditService;

    private LotteryService lotteryService;
    @Mock private BlackjackRoundRepository blackjackRounds;
    private final Instant fixedNow = Instant.parse("2026-12-12T14:00:00Z");

    private User studentUser;
    private Student student;
    private Authentication studentAuth;
    private User adminUser;
    private LotteryConfig enabledConfig;

    @BeforeEach
    void setUp() {
        TimeProvider timeProvider = new TimeProvider(Clock.fixed(fixedNow, ZoneOffset.UTC));
        lotteryService = new LotteryService(
                configRepository,
                rewardRepository,
                spinRepository,
                studentRepository,
                userRepository,
                academicGroupRepository,
                studentLabRepository,
                labScoreRepository,
                labScoreService,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                leaderboardService,
                timeProvider,
                blackjackRounds, org.mockito.Mockito.mock(com.arcx.ctfplatform.lottery.repository.CrashRoundRepository.class)
        );
        lotteryService.setQuizQuestionRepository(quizQuestionRepository);
        lotteryService.setCompetitionRepository(competitionRepository);
        lotteryService.setAuditService(auditService);
        lotteryService.setRandom(new Random(42));

        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        student = Student.builder()
                .id(studentId)
                .userId(userId)
                .studentCode("S-001")
                .firstName("Иван")
                .lastName("Иванов")
                .status(StudentStatus.ACTIVE)
                .build();
        studentAuth = new UsernamePasswordAuthenticationToken(studentUser, null, List.of());
        adminUser = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();

        enabledConfig = LotteryConfig.builder()
                .id((short) 1)
                .enabled(true)
                .title("Додеп")
                .acceptCtf(true)
                .minBetCtf(5)
                .acceptLab(true)
                .minBetLab(BigDecimal.valueOf(2.0))
                .acceptKt(true)
                .minBetKt(BigDecimal.valueOf(2.0))
                .updatedAt(fixedNow)
                .build();

        lenient().when(configRepository.findById((short) 1)).thenReturn(Optional.of(enabledConfig));
        lenient().when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        lenient().when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(student));
        lenient().when(studentRepository.findAllById(any())).thenReturn(List.of(student));
        lenient().when(spinRepository.save(any(LotterySpin.class))).thenAnswer(inv -> {
            LotterySpin s = inv.getArgument(0);
            if (s.getId() == null) {
                s.setId(UUID.randomUUID());
            }
            return s;
        });
    }

    @Test
    void toggleEnabledRejectsWhenNoStakeSourcesAccepted() {
        enabledConfig.setAcceptCtf(false);
        enabledConfig.setAcceptLab(false);
        enabledConfig.setAcceptKt(false);

        assertThatThrownBy(() -> lotteryService.toggleEnabled(new AdminLotteryToggleRequest(true), adminUser))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("источник ставки");
    }

    @Test
    void updateAdminConfigValidatesExamGradeAndCtfInteger() {
        AdminLotteryUpdateRequest badExam = new AdminLotteryUpdateRequest(
                true, "Додеп", null, true, 5, true, 2.0, true, 2.0,
                List.of(new LotteryRewardInputDto(null, "Оценка 6", LotteryRewardType.EXAM_GRADE, 6.0, 10.0, "#10b981", 0))
        );
        assertThatThrownBy(() -> lotteryService.updateAdminConfig(badExam, adminUser))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("от 2 до 5");

        AdminLotteryUpdateRequest badCtf = new AdminLotteryUpdateRequest(
                true, "Додеп", null, true, 5, true, 2.0, true, 2.0,
                List.of(new LotteryRewardInputDto(null, "+2.5 CTF", LotteryRewardType.ADD_CTF, 2.5, 10.0, "#10b981", 0))
        );
        assertThatThrownBy(() -> lotteryService.updateAdminConfig(badCtf, adminUser))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("целым числом");
    }

    @Test
    void getAdminStateNormalizesProbabilityPercentages() {
        LotteryReward r1 = LotteryReward.builder()
                .id(UUID.randomUUID()).label("A").rewardType(LotteryRewardType.ADD_CTF)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(1))
                .color("#10b981").sortOrder(0).active(true).build();
        LotteryReward r2 = LotteryReward.builder()
                .id(UUID.randomUUID()).label("B").rewardType(LotteryRewardType.ADD_CTF)
                .rewardValue(BigDecimal.valueOf(10)).weight(BigDecimal.valueOf(3))
                .color("#3b82f6").sortOrder(1).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(r1, r2));
        when(spinRepository.findAll(ArgumentMatchers.<Specification<LotterySpin>>any(), any(Pageable.class)))
                .thenReturn(Page.empty());

        AdminLotteryStateDto state = lotteryService.getAdminState(AdminHistory.Filter.ALL);
        assertThat(state.rewards()).hasSize(2);
        assertThat(state.rewards().get(0).probabilityPercent()).isEqualTo(25.0);
        assertThat(state.rewards().get(1).probabilityPercent()).isEqualTo(75.0);
    }

    @Test
    void ctfStakeAndSubCtfRewardClampWithoutNegativeDebt() {
        // Student has 10 CTF points from an attempt
        Attempt attempt = Attempt.builder().studentId(student.getId()).isCorrect(true).scoreAwarded(10).build();
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of(attempt));

        LotteryReward subCtf = LotteryReward.builder()
                .id(UUID.randomUUID()).label("-15 CTF").rewardType(LotteryRewardType.SUB_CTF)
                .rewardValue(BigDecimal.valueOf(15)).weight(BigDecimal.valueOf(100))
                .color("#ef4444").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(subCtf));

        // After deducting 5 stake, 5 CTF remains; SUB_CTF 15 must clamp to -5 (not -15)
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of()) // during stake check
                .thenReturn(List.of(ScoreAdjustment.builder().studentId(student.getId()).points(-5).build())) // during SUB_CTF check
                .thenReturn(List.of(
                        ScoreAdjustment.builder().studentId(student.getId()).points(-5).build(),
                        ScoreAdjustment.builder().studentId(student.getId()).points(-5).build()
                ));

        LotterySpinResultDto result = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.CTF, null, 5.0));

        assertThat(result.spin().status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(result.spin().appliedDelta()).isEqualTo(-5.0);
        assertThat(result.spin().newValue()).isEqualTo(0.0);

        ArgumentCaptor<ScoreAdjustment> captor = ArgumentCaptor.forClass(ScoreAdjustment.class);
        verify(scoreAdjustmentRepository, times(2)).save(captor.capture());
        assertThat(captor.getAllValues().get(0).getPoints()).isEqualTo(-5);
        assertThat(captor.getAllValues().get(1).getPoints()).isEqualTo(-5);
    }

    @Test
    void labStakeDemotesAcceptedBelow40PercentAndAddLabCapsAtMaxWithoutPromotingAccepted() {
        // Lab 1 maxTotal is 10.0; 40% threshold is 4.0
        StudentLab lab1 = StudentLab.builder()
                .student(student).labNumber(1).score(5.0).rawScore(4.0).defenseScore(1.0)
                .maxRawScore(8.0).maxDefenseScore(2.0).isAccepted(true).build();
        StudentLab lab2 = StudentLab.builder()
                .student(student).labNumber(2).score(10.0).rawScore(8.0).defenseScore(2.0)
                .maxRawScore(10.0).maxDefenseScore(2.0).isAccepted(false).build(); // maxTotal 12.0, unaccepted

        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(lab2));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(lab1, lab2));

        // Preserve manual override on LabScore
        LabScore manualScore = LabScore.builder().student(student).score(15).manualScoreOverride(true).build();
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.of(manualScore));

        LotteryReward addLab = LotteryReward.builder()
                .id(UUID.randomUUID()).label("+5 к ЛР").rewardType(LotteryRewardType.ADD_LAB)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(100))
                .color("#3b82f6").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(addLab));

        // Stake 2.0 from Lab 1 -> Lab 1 drops 5.0 -> 3.0 (< 4.0 -> demotes accepted = false)
        LotterySpinResultDto spinResult = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.LAB, 1, 2.0));
        assertThat(lab1.getScore()).isEqualTo(3.0);
        assertThat(lab1.isAccepted()).isFalse();
        assertThat(manualScore.getScore()).isEqualTo(13);
        assertThat(spinResult.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);

        // Apply +5 to Lab 2 (currently 10.0 / 12.0, accepted = false) -> capped at 12.0, accepted stays false!
        LotterySpin pending = LotterySpin.builder()
                .id(spinResult.spin().id())
                .studentId(student.getId())
                .stakeSource(LotteryStakeSource.LAB)
                .stakeSlot(1)
                .stakeAmount(BigDecimal.valueOf(2.0))
                .rewardType(LotteryRewardType.ADD_LAB)
                .rewardLabel("+5 к ЛР")
                .rewardValue(BigDecimal.valueOf(5.0))
                .rewardColor("#3b82f6")
                .status(LotterySpinStatus.PENDING_TARGET)
                .createdAt(fixedNow)
                .build();
        when(spinRepository.findById(pending.getId())).thenReturn(Optional.of(pending));

        LotterySpinResultDto applied = lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(2));
        assertThat(applied.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(applied.spin().remainingValue()).isEqualTo(3.0);
        assertThat(applied.spin().appliedDelta()).isEqualTo(2.0);
        assertThat(applied.spin().newValue()).isEqualTo(12.0);
        assertThat(lab2.isAccepted()).isFalse();
        assertThat(manualScore.getScore()).isEqualTo(15);
        verify(labScoreService, never()).updateAggregatedLabScore(any());
    }

    @Test
    void subLabRejectsZeroPointLabAndAutoAppliesWhenAllLabsZero() {
        // Case 1: All labs 0 after stake -> immediate APPLIED delta 0
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(2.0).isAccepted(false).build();
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(studentLabRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(lab1)); // after stake lab1.score becomes 0.0

        LotteryReward subLab = LotteryReward.builder()
                .id(UUID.randomUUID()).label("-3 к ЛР").rewardType(LotteryRewardType.SUB_LAB)
                .rewardValue(BigDecimal.valueOf(3)).weight(BigDecimal.valueOf(100))
                .color("#ef4444").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(subLab));

        LotterySpinResultDto res = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.LAB, 1, 2.0));
        assertThat(res.spin().status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(res.spin().appliedDelta()).isEqualTo(0.0);

        // Case 2: Pending SUB_LAB rejects choosing a 0-point lab
        LotterySpin pending = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.SUB_LAB)
                .rewardLabel("-3 к ЛР").rewardValue(BigDecimal.valueOf(3)).rewardColor("#ef4444")
                .status(LotterySpinStatus.PENDING_TARGET).targetDeadlineAt(fixedNow.plusSeconds(600))
                .createdAt(fixedNow).build();
        when(spinRepository.findById(pending.getId())).thenReturn(Optional.of(pending));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 3)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(3)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("0 баллов");
    }

    @Test
    void ktAddRejectsUnconfiguredSlotAndExamGradeOverwritesExistingHigherGrade() {
        UUID kt1TestId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test kt1Test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1TestId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1)
                .status(TestStatus.PUBLISHED).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1Test));
        when(quizQuestionRepository.findAllByTestIdIn(List.of(kt1TestId)))
                .thenReturn(List.of(QuizQuestion.builder().testId(kt1TestId).points(25).build()));
        when(quizAttemptRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(QuizAttempt.builder()
                        .quizId(kt1TestId).studentId(student.getId())
                        .status(QuizAttemptStatus.COMPLETED).score(20.0).build()));

        // Pending ADD_KT (+10): KT 1 has max 25 (current 20), KT 2 has max 0 (unconfigured)
        LotterySpin pendingKt = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.KT)
                .stakeSlot(1).stakeAmount(BigDecimal.valueOf(2.0)).rewardType(LotteryRewardType.ADD_KT)
                .rewardLabel("+10 КТ").rewardValue(BigDecimal.valueOf(10)).rewardColor("#8b5cf6")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pendingKt.getId())).thenReturn(Optional.of(pendingKt));

        // KT 2 is unconfigured (max 0) -> rejected
        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(2)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("не настроена");

        // KT 1 is configured (20 / 25) -> capped at 25.0 (+5 delta), manual override set
        LotterySpinResultDto applied = lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(1));
        assertThat(applied.spin().newValue()).isEqualTo(25.0);
        assertThat(applied.spin().appliedDelta()).isEqualTo(5.0);
        assertThat(student.getKt1()).isEqualTo(25.0);
        assertThat(student.isKt1ManualOverride()).isTrue();

        // EXAM_GRADE overwrites existing 5 -> 2 (Decision 3А)
        student.setExamScore(5);
        LotteryReward exam2 = LotteryReward.builder()
                .id(UUID.randomUUID()).label("Экзамен: 2").rewardType(LotteryRewardType.EXAM_GRADE)
                .rewardValue(BigDecimal.valueOf(2)).weight(BigDecimal.valueOf(100))
                .color("#ef4444").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(exam2));
        when(spinRepository.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(student.getId(), LotterySpinStatus.PENDING_TARGET))
                .thenReturn(Optional.empty());

        LotterySpinResultDto examResult = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.KT, 1, 2.0));
        assertThat(student.getExamScore()).isEqualTo(2);
        assertThat(examResult.spin().newValue()).isEqualTo(2.0);
    }

    @Test
    void expiredSubLabPenaltyAutoAppliesToHighestScoringLab() {
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(8.0).isAccepted(true).build();
        StudentLab lab5 = StudentLab.builder().student(student).labNumber(5).score(15.0).isAccepted(true).build();
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(lab2, lab5));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 5)).thenReturn(Optional.of(lab5));

        LotterySpin expired = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.SUB_LAB)
                .rewardLabel("-4 к ЛР").rewardValue(BigDecimal.valueOf(4)).rewardColor("#ef4444")
                .status(LotterySpinStatus.PENDING_TARGET)
                .targetDeadlineAt(fixedNow.minusSeconds(30))
                .createdAt(fixedNow.minusSeconds(630)).build();

        when(spinRepository.findAllByStatusAndTargetDeadlineAtBefore(LotterySpinStatus.PENDING_TARGET, fixedNow))
                .thenReturn(List.of(expired));
        when(spinRepository.findById(expired.getId())).thenReturn(Optional.of(expired));

        int count = lotteryService.autoApplyExpiredPenalties();
        assertThat(count).isEqualTo(1);
        assertThat(expired.getStatus()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(expired.isAutoApplied()).isTrue();
        assertThat(expired.getTargetSlot()).isEqualTo(5);
        assertThat(lab5.getScore()).isEqualTo(11.0);
    }

    @Test
    void rejectsIneligibleStudentStatusAndDisabledWheel() {
        student.setStatus(StudentStatus.BLOCKED);
        assertThatThrownBy(() -> lotteryService.getStudentState(studentAuth))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("заблокирована");

        student.setStatus(StudentStatus.ACTIVE);
        enabledConfig.setEnabled(false);
        assertThatThrownBy(() -> lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.CTF, null, 5.0)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("отключено");
    }

    @Test
    void adminForceApplyPendingSpinWorks() {
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(6.0).isAccepted(true).build();
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));

        LotterySpin pending = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.SUB_LAB)
                .rewardLabel("-3 к ЛР").rewardValue(BigDecimal.valueOf(3)).rewardColor("#ef4444")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pending.getId())).thenReturn(Optional.of(pending));

        LotterySpinDto dto = lotteryService.forceApplyPendingSpin(pending.getId(), new AdminForceApplyRequest(1), adminUser);
        assertThat(dto.status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(dto.autoApplied()).isTrue();
        assertThat(lab1.getScore()).isEqualTo(3.0);
    }

    @Test
    void stakeMultiplierScalesCtfRewardsAndPenaltiesSymmetricallyButNotExamGrade() {
        Attempt attempt = Attempt.builder().studentId(student.getId()).isCorrect(true).scoreAwarded(30).build();
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of(attempt));

        // minBetCtf = 5, stake = 10 -> multiplier x2.0 -> +5 becomes +10
        LotteryReward addCtf = LotteryReward.builder()
                .id(UUID.randomUUID()).label("+5 CTF").rewardType(LotteryRewardType.ADD_CTF)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(100))
                .color("#10b981").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(addCtf));
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of())
                .thenReturn(List.of(ScoreAdjustment.builder().studentId(student.getId()).points(-10).build()))
                .thenReturn(List.of(
                        ScoreAdjustment.builder().studentId(student.getId()).points(-10).build(),
                        ScoreAdjustment.builder().studentId(student.getId()).points(10).build()
                ));

        LotterySpinResultDto winRes = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.CTF, null, 10.0));
        assertThat(winRes.spin().stakeMultiplier()).isEqualTo(2.0);
        assertThat(winRes.spin().rewardValue()).isEqualTo(10.0);
        assertThat(winRes.spin().appliedDelta()).isEqualTo(10.0);
        assertThat(winRes.spin().rewardLabel()).contains("×2");

        // minBetCtf = 5, stake = 15 -> multiplier x3.0 -> EXAM_GRADE 5 stays 5
        LotteryReward exam5 = LotteryReward.builder()
                .id(UUID.randomUUID()).label("Экзамен: 5").rewardType(LotteryRewardType.EXAM_GRADE)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(100))
                .color("#ec4899").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(exam5));
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        LotterySpinResultDto examRes = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.CTF, null, 15.0));
        assertThat(examRes.spin().stakeMultiplier()).isEqualTo(3.0);
        assertThat(examRes.spin().rewardValue()).isEqualTo(5.0);
        assertThat(student.getExamScore()).isEqualTo(5);
    }

    @Test
    void addLabOverflowDistributesStepByStepAcrossMultipleLabsAndRejectsFullLab() {
        // minBetLab = 2.0, stake = 6.0 on Lab 4 -> multiplier x3.0 -> +5 becomes +15
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(8.0).isAccepted(true).build(); // max 10 -> cap +2
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(0.0).isAccepted(false).build(); // max 12 -> cap +12
        StudentLab lab3 = StudentLab.builder().student(student).labNumber(3).score(0.0).isAccepted(false).build(); // max 12 -> +1
        StudentLab lab4 = StudentLab.builder().student(student).labNumber(4).score(10.0).isAccepted(true).build(); // stake 6 -> becomes 4.0

        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(lab2));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 3)).thenReturn(Optional.of(lab3));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 4)).thenReturn(Optional.of(lab4));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(lab1, lab2, lab3, lab4));

        LotteryReward addLab = LotteryReward.builder()
                .id(UUID.randomUUID()).label("+5 к ЛР").rewardType(LotteryRewardType.ADD_LAB)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(100))
                .color("#3b82f6").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(addLab));

        LotterySpinResultDto spinRes = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.LAB, 4, 6.0));
        assertThat(spinRes.spin().stakeMultiplier()).isEqualTo(3.0);
        assertThat(spinRes.spin().rewardValue()).isEqualTo(15.0);
        assertThat(spinRes.spin().remainingValue()).isEqualTo(15.0);
        assertThat(spinRes.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);

        LotterySpin pending = LotterySpin.builder()
                .id(spinRes.spin().id()).studentId(student.getId()).stakeSource(LotteryStakeSource.LAB)
                .stakeSlot(4).stakeAmount(BigDecimal.valueOf(6.0)).stakeMultiplier(BigDecimal.valueOf(3.0))
                .rewardType(LotteryRewardType.ADD_LAB).rewardLabel("+5 к ЛР (×3 → 15)")
                .rewardValue(BigDecimal.valueOf(15.0)).remainingValue(BigDecimal.valueOf(15.0))
                .rewardColor("#3b82f6").status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pending.getId())).thenReturn(Optional.of(pending));

        // Step 1: Lab 1 (8/10 -> 10/10, +2, remaining 13, stays PENDING_TARGET)
        LotterySpinResultDto step1 = lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(1));
        assertThat(step1.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(step1.spin().remainingValue()).isEqualTo(13.0);
        assertThat(step1.spin().appliedDelta()).isEqualTo(2.0);
        assertThat(step1.spin().allocations()).hasSize(1);

        // Selecting Lab 1 again (already 10/10) is rejected
        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(1)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("уже на максимуме");

        // Step 2: Lab 2 (0/12 -> 12/12, +12, remaining 1, stays PENDING_TARGET)
        LotterySpinResultDto step2 = lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(2));
        assertThat(step2.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(step2.spin().remainingValue()).isEqualTo(1.0);
        assertThat(step2.spin().appliedDelta()).isEqualTo(14.0);

        // Step 3: Lab 3 (0/12 -> 1/12, +1, remaining 0 -> APPLIED)
        LotterySpinResultDto step3 = lotteryService.applyPendingTarget(
                studentAuth, pending.getId(), new LotteryApplyTargetRequest(3));
        assertThat(step3.spin().status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(step3.spin().remainingValue()).isEqualTo(0.0);
        assertThat(step3.spin().appliedDelta()).isEqualTo(15.0);
        assertThat(step3.spin().allocations()).hasSize(3);
    }

    @Test
    void expiredSubLabPenaltyDrainsAcrossMultipleLabs() {
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(4.0).isAccepted(true).build();
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(6.0).isAccepted(true).build();
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(lab1, lab2));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(lab2));

        LotterySpin expired = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.valueOf(15)).stakeMultiplier(BigDecimal.valueOf(3.0))
                .rewardType(LotteryRewardType.SUB_LAB).rewardLabel("-3 к ЛР (×3 → 9)")
                .rewardValue(BigDecimal.valueOf(9)).remainingValue(BigDecimal.valueOf(9))
                .rewardColor("#ef4444").status(LotterySpinStatus.PENDING_TARGET)
                .targetDeadlineAt(fixedNow.minusSeconds(30)).createdAt(fixedNow.minusSeconds(630)).build();

        when(spinRepository.findAllByStatusAndTargetDeadlineAtBefore(LotterySpinStatus.PENDING_TARGET, fixedNow))
                .thenReturn(List.of(expired));
        when(spinRepository.findById(expired.getId())).thenReturn(Optional.of(expired));

        int count = lotteryService.autoApplyExpiredPenalties();
        assertThat(count).isEqualTo(1);
        assertThat(expired.getStatus()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(expired.getRemainingValue().doubleValue()).isEqualTo(0.0);
        assertThat(expired.getAppliedDelta().doubleValue()).isEqualTo(-9.0);
        assertThat(lab2.getScore()).isEqualTo(0.0);
        assertThat(lab1.getScore()).isEqualTo(1.0);
        assertThat(expired.getAllocations()).hasSize(2);
    }

    @Test
    void addKtRequiresNativeFirstThenAllowsCrossCategoryTransferToLabAndCtf() {
        UUID kt1TestId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test kt1Test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1TestId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1)
                .status(TestStatus.PUBLISHED).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1Test));
        when(quizQuestionRepository.findAllByTestIdIn(List.of(kt1TestId)))
                .thenReturn(List.of(QuizQuestion.builder().testId(kt1TestId).points(25).build()));
        when(quizAttemptRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(QuizAttempt.builder()
                        .quizId(kt1TestId).studentId(student.getId())
                        .status(QuizAttemptStatus.COMPLETED).score(23.0).build()));

        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(7.0).isAccepted(true).build(); // max 10 -> cap +3
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));

        Attempt attempt = Attempt.builder().studentId(student.getId()).isCorrect(true).scoreAwarded(20).build();
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of(attempt));

        LotterySpin pendingKt = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.ADD_KT)
                .rewardLabel("+10 к КТ").rewardValue(BigDecimal.valueOf(10))
                .remainingValue(BigDecimal.valueOf(10)).rewardColor("#8b5cf6")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pendingKt.getId())).thenReturn(Optional.of(pendingKt));

        // While KT 1 still has capacity (23/25), cross-category transfer to LAB or CTF is rejected
        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(1, LotteryStakeSource.LAB)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("контрольные точки до максимума");
        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(null, LotteryStakeSource.CTF)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("контрольные точки до максимума");

        // Step 1: Fill KT 1 (23 -> 25, +2, remaining 8)
        LotterySpinResultDto step1 = lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(1));
        assertThat(step1.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(step1.spin().remainingValue()).isEqualTo(8.0);

        // Step 2: Now all configured KTs are full -> transfer to Lab 1 (7 -> 10, +3, remaining 5)
        LotterySpinResultDto step2 = lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(1, LotteryStakeSource.LAB));
        assertThat(step2.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(step2.spin().remainingValue()).isEqualTo(5.0);
        assertThat(lab1.getScore()).isEqualTo(10.0);

        // Step 3: Transfer remaining 5 to CTF -> APPLIED
        LotterySpinResultDto step3 = lotteryService.applyPendingTarget(
                studentAuth, pendingKt.getId(), new LotteryApplyTargetRequest(null, LotteryStakeSource.CTF));
        assertThat(step3.spin().status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(step3.spin().remainingValue()).isEqualTo(0.0);
        assertThat(step3.spin().appliedDelta()).isEqualTo(10.0);
        assertThat(step3.spin().allocations()).hasSize(3);
        assertThat(step3.spin().allocations().get(0).source()).isEqualTo(LotteryStakeSource.KT);
        assertThat(step3.spin().allocations().get(1).source()).isEqualTo(LotteryStakeSource.LAB);
        assertThat(step3.spin().allocations().get(2).source()).isEqualTo(LotteryStakeSource.CTF);
        assertThat(step3.spin().allocations().get(2).slot()).isNull();
    }

    @Test
    void addKtWhenAllKtsAlreadyFullStaysPendingForCrossCategoryTransfer() {
        UUID kt1TestId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test kt1Test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1TestId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1)
                .status(TestStatus.PUBLISHED).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1Test));
        when(quizQuestionRepository.findAllByTestIdIn(List.of(kt1TestId)))
                .thenReturn(List.of(QuizQuestion.builder().testId(kt1TestId).points(25).build()));
        when(quizAttemptRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(QuizAttempt.builder()
                        .quizId(kt1TestId).studentId(student.getId())
                        .status(QuizAttemptStatus.COMPLETED).score(25.0).build()));

        Attempt attempt = Attempt.builder().studentId(student.getId()).isCorrect(true).scoreAwarded(20).build();
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of(attempt));

        LotteryReward addKt = LotteryReward.builder()
                .id(UUID.randomUUID()).label("+5 к КТ").rewardType(LotteryRewardType.ADD_KT)
                .rewardValue(BigDecimal.valueOf(5)).weight(BigDecimal.valueOf(100))
                .color("#8b5cf6").sortOrder(0).active(true).build();
        when(rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc()).thenReturn(List.of(addKt));

        LotterySpinResultDto spinRes = lotteryService.spin(
                studentAuth, new LotterySpinRequest(LotteryStakeSource.CTF, null, 5.0));
        assertThat(spinRes.spin().status()).isEqualTo(LotterySpinStatus.PENDING_TARGET);
        assertThat(spinRes.spin().remainingValue()).isEqualTo(5.0);
    }

    @Test
    void addLabWhenAllLabsFullTransfersToKtOrCtfAndSubRejectsCrossCategory() {
        List<StudentLab> fullLabs = java.util.stream.IntStream.rangeClosed(1, 8)
                .mapToObj(i -> StudentLab.builder()
                        .student(student).labNumber(i)
                        .score(LabScoreService.getLabSpec(i).maxTotal()).isAccepted(true).build())
                .toList();
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(fullLabs);

        UUID kt1TestId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test kt1Test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1TestId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1)
                .status(TestStatus.PUBLISHED).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1Test));
        when(quizQuestionRepository.findAllByTestIdIn(List.of(kt1TestId)))
                .thenReturn(List.of(QuizQuestion.builder().testId(kt1TestId).points(25).build()));
        when(quizAttemptRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(QuizAttempt.builder()
                        .quizId(kt1TestId).studentId(student.getId())
                        .status(QuizAttemptStatus.COMPLETED).score(20.0).build()));

        LotterySpin pendingAddLab = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.ADD_LAB)
                .rewardLabel("+4 к ЛР").rewardValue(BigDecimal.valueOf(4))
                .remainingValue(BigDecimal.valueOf(4)).rewardColor("#3b82f6")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pendingAddLab.getId())).thenReturn(Optional.of(pendingAddLab));

        LotterySpinResultDto res = lotteryService.applyPendingTarget(
                studentAuth, pendingAddLab.getId(), new LotteryApplyTargetRequest(1, LotteryStakeSource.KT));
        assertThat(res.spin().status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(student.getKt1()).isEqualTo(24.0);

        // SUB_LAB never allows cross-category transfer
        LotterySpin pendingSubLab = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.SUB_LAB)
                .rewardLabel("-3 к ЛР").rewardValue(BigDecimal.valueOf(3))
                .remainingValue(BigDecimal.valueOf(3)).rewardColor("#ef4444")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pendingSubLab.getId())).thenReturn(Optional.of(pendingSubLab));

        assertThatThrownBy(() -> lotteryService.applyPendingTarget(
                studentAuth, pendingSubLab.getId(), new LotteryApplyTargetRequest(null, LotteryStakeSource.CTF)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Для штрафов перенос в другую категорию недоступен");
    }

    @Test
    void forceApplyFallsBackToCtfWhenAllKtsAndLabsAreFull() {
        UUID kt1TestId = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test kt1Test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1TestId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1)
                .status(TestStatus.PUBLISHED).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1Test));
        when(quizQuestionRepository.findAllByTestIdIn(List.of(kt1TestId)))
                .thenReturn(List.of(QuizQuestion.builder().testId(kt1TestId).points(25).build()));
        when(quizAttemptRepository.findAllByStudentId(student.getId()))
                .thenReturn(List.of(QuizAttempt.builder()
                        .quizId(kt1TestId).studentId(student.getId())
                        .status(QuizAttemptStatus.COMPLETED).score(25.0).build()));

        List<StudentLab> fullLabs = java.util.stream.IntStream.rangeClosed(1, 8)
                .mapToObj(i -> StudentLab.builder()
                        .student(student).labNumber(i)
                        .score(LabScoreService.getLabSpec(i).maxTotal()).isAccepted(true).build())
                .toList();
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(fullLabs);

        LotterySpin pendingKt = LotterySpin.builder()
                .id(UUID.randomUUID()).studentId(student.getId()).stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN).rewardType(LotteryRewardType.ADD_KT)
                .rewardLabel("+6 к КТ").rewardValue(BigDecimal.valueOf(6))
                .remainingValue(BigDecimal.valueOf(6)).rewardColor("#8b5cf6")
                .status(LotterySpinStatus.PENDING_TARGET).createdAt(fixedNow).build();
        when(spinRepository.findById(pendingKt.getId())).thenReturn(Optional.of(pendingKt));

        LotterySpinDto dto = lotteryService.forceApplyPendingSpin(pendingKt.getId(), null, adminUser);
        assertThat(dto.status()).isEqualTo(LotterySpinStatus.APPLIED);
        assertThat(dto.appliedDelta()).isEqualTo(6.0);
        assertThat(dto.allocations()).hasSize(1);
        assertThat(dto.allocations().get(0).source()).isEqualTo(LotteryStakeSource.CTF);
    }

    @Test
    void requireNoPendingDropAndNonLockingStudentLookup() {
        var jdbc = org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class);
        lotteryService.setJdbcTemplate(null);
        assertThat(lotteryService.hasPendingDrop(student.getId())).isFalse();
        lotteryService.requireNoPendingDrop(student);

        lotteryService.setJdbcTemplate(jdbc);
        when(jdbc.queryForObject(
                ArgumentMatchers.contains("ctf_drop_openings"),
                ArgumentMatchers.eq(Boolean.class),
                ArgumentMatchers.eq(student.getId())))
                .thenReturn(true);
        assertThat(lotteryService.hasPendingDrop(student.getId())).isTrue();
        assertThatThrownBy(() -> lotteryService.requireNoPendingDrop(student))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage(LotteryService.PENDING_DROP_MESSAGE);

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(student));
        Student resolved = lotteryService.resolveEligibleStudent(studentAuth);
        assertThat(resolved).isSameAs(student);
        verify(studentRepository).findByUserId(studentUser.getId());
        verify(studentRepository, never()).findByUserIdWithLock(any());
    }
}
