package com.arcx.ctfplatform.modifiers.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetRequest;
import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetResponse;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeClaimDto;
import com.arcx.ctfplatform.modifiers.dto.RedeemPromoCodeResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentPromoStateDto;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaimStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PromoCodeServiceTest {

    @Mock
    private PromoCodeRepository promoCodeRepository;
    @Mock
    private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private StudentLabRepository studentLabRepository;
    @Mock
    private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock
    private LotteryService lotteryService;
    @Mock
    private LeaderboardService leaderboardService;
    @Mock
    private TimeProvider timeProvider;

    private PromoCodeService promoCodeService;

    private UUID userId;
    private UUID studentId;
    private UUID compId;
    private Instant now;
    private Student student;

    @BeforeEach
    void setUp() {
        promoCodeService = new PromoCodeService(
                promoCodeRepository,
                promoCodeClaimRepository,
                studentRepository,
                studentLabRepository,
                scoreAdjustmentRepository,
                lotteryService,
                leaderboardService,
                timeProvider
        );
        userId = UUID.randomUUID();
        studentId = UUID.randomUUID();
        compId = UUID.randomUUID();
        now = Instant.parse("2026-12-25T12:00:00Z");

        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("ИБ-21").build();
        student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Иван")
                .lastName("Петров")
                .academicGroup(group)
                .studentCode("STU-1")
                .status(StudentStatus.ACTIVE)
                .build();

        lenient().when(timeProvider.now()).thenReturn(now);
        lenient().when(promoCodeRepository.save(any(PromoCode.class))).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(promoCodeClaimRepository.save(any(PromoCodeClaim.class))).thenAnswer(inv -> {
            PromoCodeClaim c = inv.getArgument(0);
            if (c.getId() == null) {
                c.setId(UUID.randomUUID());
            }
            return c;
        });
        lenient().when(scoreAdjustmentRepository.save(any(ScoreAdjustment.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private StudentLotteryBalancesDto buildBalances(int ctf, double[] labCurrents, double[] labMaxes,
                                                    double[] ktCurrents, double[] ktMaxes, Integer examScore) {
        List<StudentLotteryBalancesDto.LabBalanceDto> labs = new ArrayList<>(8);
        for (int i = 0; i < 8; i++) {
            labs.add(new StudentLotteryBalancesDto.LabBalanceDto(
                    i + 1, "ЛР " + (i + 1), labCurrents[i], labMaxes[i], labCurrents[i] >= labMaxes[i] && labMaxes[i] > 0));
        }
        List<StudentLotteryBalancesDto.KtBalanceDto> kts = new ArrayList<>(4);
        for (int i = 0; i < 4; i++) {
            kts.add(new StudentLotteryBalancesDto.KtBalanceDto(
                    i + 1, "КТ " + (i + 1), ktCurrents[i], ktMaxes[i], ktMaxes[i] > 0.0));
        }
        return new StudentLotteryBalancesDto(ctf, labs, kts, examScore);
    }

    private double[] fullArray(double value, int size) {
        double[] arr = new double[size];
        for (int i = 0; i < size; i++) {
            arr[i] = value;
        }
        return arr;
    }

    @Test
    @DisplayName("1. Validation errors: blank, unknown, blocked/unverified, already used, expired, exhausted")
    void validationErrorsReturnRussianMessages() {
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "   "))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Промокод не найден или введён неверно");

        student.setStatus(StudentStatus.PENDING_BINDING_VERIFICATION);
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CODE"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Активация промокодов недоступна");

        student.setStatus(StudentStatus.BLOCKED);
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CODE"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Активация промокодов недоступна");

        student.setStatus(StudentStatus.ACTIVE);
        when(promoCodeRepository.findByCodeForUpdate("UNKNOWN")).thenReturn(Optional.empty());
        when(promoCodeRepository.findByCode("UNKNOWN")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "unknown"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Промокод не найден или введён неверно");

        PromoCode promo = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("CTF50")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(50))
                .maxUses(1)
                .usedCount(0)
                .expiresAt(now.plusSeconds(60))
                .build();
        when(promoCodeRepository.findByCodeForUpdate("CTF50")).thenReturn(Optional.of(promo));
        when(promoCodeClaimRepository.existsByPromoCodeIdAndStudentId(promo.getId(), studentId)).thenReturn(true);
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CTF50"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Вы уже использовали этот промокод ранее");

        when(promoCodeClaimRepository.existsByPromoCodeIdAndStudentId(promo.getId(), studentId)).thenReturn(false);

        promo.setExpiresAt(now);
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CTF50"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Срок действия этого промокода истёк");

        promo.setExpiresAt(now.minusSeconds(1));
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CTF50"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Срок действия этого промокода истёк");

        promo.setExpiresAt(now.plusSeconds(60));
        promo.setUsedCount(1);
        assertThatThrownBy(() -> promoCodeService.redeemCode(userId, "CTF50"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Лимит использований этого промокода исчерпан");
    }

    @Test
    @DisplayName("2. ADD_CTF creates positive ScoreAdjustment; SUB_CTF clamps at 0")
    void addAndSubCtfAdjustScoreProperly() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(30, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        StudentLotteryBalancesDto balances = buildBalances(30, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(balances);

        PromoCode addPromo = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("ADD50")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(50))
                .maxUses(5)
                .usedCount(0)
                .build();
        when(promoCodeRepository.findByCodeForUpdate("ADD50")).thenReturn(Optional.of(addPromo));

        RedeemPromoCodeResponse addResp = promoCodeService.redeemCode(userId, "ADD50");
        assertThat(addResp.accepted()).isTrue();
        assertThat(addResp.bonusPoints()).isEqualTo(50);
        assertThat(addResp.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(addResp.claim().appliedDelta()).isEqualByComparingTo("50");
        assertThat(addResp.claim().previousValue()).isEqualByComparingTo("30");
        assertThat(addResp.claim().newValue()).isEqualByComparingTo("80");
        assertThat(addResp.claim().allocations()).hasSize(1);
        assertThat(addResp.claim().allocations().get(0).source()).isEqualTo(LotteryStakeSource.CTF);

        ArgumentCaptor<ScoreAdjustment> adjCaptor = ArgumentCaptor.forClass(ScoreAdjustment.class);
        verify(scoreAdjustmentRepository).save(adjCaptor.capture());
        assertThat(adjCaptor.getValue().getPoints()).isEqualTo(50);
        assertThat(adjCaptor.getValue().getCompetitionId()).isEqualTo(compId);
        assertThat(adjCaptor.getValue().getReason()).contains("ADD50");

        PromoCode subPromo = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("SUB100")
                .modifierType(PromoModifierType.SUB_CTF)
                .value(BigDecimal.valueOf(100))
                .maxUses(5)
                .usedCount(0)
                .build();
        when(promoCodeRepository.findByCodeForUpdate("SUB100")).thenReturn(Optional.of(subPromo));

        RedeemPromoCodeResponse subResp = promoCodeService.redeemCode(userId, "SUB100");
        assertThat(subResp.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(subResp.claim().appliedDelta()).isEqualByComparingTo("-30");
        assertThat(subResp.claim().previousValue()).isEqualByComparingTo("30");
        assertThat(subResp.claim().newValue()).isEqualByComparingTo("0");
        verify(leaderboardService, org.mockito.Mockito.times(2)).broadcastUpdate();
    }

    @Test
    @DisplayName("3. EXAM_GRADE sets when null, upgrades 3->5, does NOT downgrade 5->4")
    void examGradeUpgradesAndNeverDowngrades() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(0, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        when(lotteryService.buildBalances(eq(student), eq(ctx)))
                .thenReturn(buildBalances(0, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), null));

        PromoCode grade3 = PromoCode.builder()
                .id(UUID.randomUUID()).code("EX3").modifierType(PromoModifierType.EXAM_GRADE)
                .value(BigDecimal.valueOf(3)).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("EX3")).thenReturn(Optional.of(grade3));

        student.setExamScore(null);
        RedeemPromoCodeResponse r1 = promoCodeService.redeemCode(userId, "EX3");
        assertThat(student.getExamScore()).isEqualTo(3);
        assertThat(r1.claim().previousValue()).isNull();
        assertThat(r1.claim().newValue()).isEqualByComparingTo("3");
        assertThat(r1.claim().appliedDelta()).isEqualByComparingTo("3");

        PromoCode grade5 = PromoCode.builder()
                .id(UUID.randomUUID()).code("EX5").modifierType(PromoModifierType.EXAM_GRADE)
                .value(BigDecimal.valueOf(5)).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("EX5")).thenReturn(Optional.of(grade5));

        RedeemPromoCodeResponse r2 = promoCodeService.redeemCode(userId, "EX5");
        assertThat(student.getExamScore()).isEqualTo(5);
        assertThat(r2.claim().previousValue()).isEqualByComparingTo("3");
        assertThat(r2.claim().newValue()).isEqualByComparingTo("5");
        assertThat(r2.claim().appliedDelta()).isEqualByComparingTo("2");

        PromoCode grade4 = PromoCode.builder()
                .id(UUID.randomUUID()).code("EX4").modifierType(PromoModifierType.EXAM_GRADE)
                .value(BigDecimal.valueOf(4)).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("EX4")).thenReturn(Optional.of(grade4));

        RedeemPromoCodeResponse r3 = promoCodeService.redeemCode(userId, "EX4");
        assertThat(student.getExamScore()).isEqualTo(5);
        assertThat(r3.claim().previousValue()).isEqualByComparingTo("5");
        assertThat(r3.claim().newValue()).isEqualByComparingTo("5");
        assertThat(r3.claim().appliedDelta()).isEqualByComparingTo("0");
        assertThat(r3.message()).contains("5");
    }

    @Test
    @DisplayName("4. ADD_LAB and ADD_KT create PENDING_TARGET claim with remainingValue=value")
    void addLabAndAddKtCreatePendingClaims() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(10, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        StudentLotteryBalancesDto balances = buildBalances(10, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(balances);

        PromoCode addLab = PromoCode.builder()
                .id(UUID.randomUUID()).code("LAB5").modifierType(PromoModifierType.ADD_LAB)
                .value(new BigDecimal("5.00")).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("LAB5")).thenReturn(Optional.of(addLab));

        RedeemPromoCodeResponse r1 = promoCodeService.redeemCode(userId, "LAB5");
        assertThat(r1.claim().status()).isEqualTo(PromoCodeClaimStatus.PENDING_TARGET);
        assertThat(r1.claim().remainingValue()).isEqualByComparingTo("5.00");
        assertThat(r1.claim().appliedAt()).isNull();
        assertThat(r1.balances()).isEqualTo(balances);

        PromoCode addKt = PromoCode.builder()
                .id(UUID.randomUUID()).code("KT3").modifierType(PromoModifierType.ADD_KT)
                .value(new BigDecimal("3.50")).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("KT3")).thenReturn(Optional.of(addKt));

        RedeemPromoCodeResponse r2 = promoCodeService.redeemCode(userId, "KT3");
        assertThat(r2.claim().status()).isEqualTo(PromoCodeClaimStatus.PENDING_TARGET);
        assertThat(r2.claim().remainingValue()).isEqualByComparingTo("3.50");
        assertThat(r2.claim().appliedAt()).isNull();
        assertThat(r2.balances()).isEqualTo(balances);
    }

    @Test
    @DisplayName("5. applyTarget for ADD_LAB: partial fill, rejects cross-category while room exists, allows overflow when full, rejects foreign/applied claims")
    void applyTargetForAddLab() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(20, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);

        PromoCode addLab = PromoCode.builder()
                .id(UUID.randomUUID()).code("LAB5").modifierType(PromoModifierType.ADD_LAB)
                .value(new BigDecimal("5.00")).maxUses(5).usedCount(1).build();
        UUID claimId = UUID.randomUUID();
        PromoCodeClaim claim = PromoCodeClaim.builder()
                .id(claimId)
                .promoCode(addLab)
                .studentId(studentId)
                .claimedAt(now.minusSeconds(60))
                .status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(new BigDecimal("5.00"))
                .appliedDelta(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .build();
        when(promoCodeClaimRepository.findByIdForUpdate(claimId)).thenReturn(Optional.of(claim));

        double[] labCurrents = {8, 0, 0, 0, 0, 0, 0, 0};
        double[] labMaxes = fullArray(10, 8);
        StudentLotteryBalancesDto partialBalances = buildBalances(20, labCurrents, labMaxes, new double[4], fullArray(25, 4), null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(partialBalances);
        when(lotteryService.applyLabMutation(eq(student), eq(1), eq(10.0), eq(false), eq(LabHistorySource.PROMO_CODE), any()))
                .thenReturn(10.0);

        // Cross-category rejected while labs still have room
        assertThatThrownBy(() -> promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.KT)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("лабораторные работы");

        // Partial fill of lab 1 leaves remainingValue=3, status=PENDING_TARGET
        ApplyPromoTargetResponse partialResp = promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB));
        assertThat(partialResp.claim().status()).isEqualTo(PromoCodeClaimStatus.PENDING_TARGET);
        assertThat(partialResp.claim().remainingValue()).isEqualByComparingTo("3.00");
        assertThat(partialResp.claim().appliedDelta()).isEqualByComparingTo("2.00");
        assertThat(partialResp.claim().allocations()).hasSize(1);
        LotteryAllocation alloc1 = partialResp.claim().allocations().get(0);
        assertThat(alloc1.source()).isEqualTo(LotteryStakeSource.LAB);
        assertThat(alloc1.slot()).isEqualTo(1);
        assertThat(alloc1.delta()).isEqualTo(2.0);
        assertThat(alloc1.previousValue()).isEqualTo(8.0);
        assertThat(alloc1.newValue()).isEqualTo(10.0);

        // Now all 8 labs are full -> cross-category transfer to CTF allowed
        StudentLotteryBalancesDto fullLabBalances = buildBalances(20, fullArray(10, 8), labMaxes, new double[4], fullArray(25, 4), null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(fullLabBalances);

        ApplyPromoTargetResponse overflowResp = promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(null, LotteryStakeSource.CTF));
        assertThat(overflowResp.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(overflowResp.claim().remainingValue()).isEqualByComparingTo("0");
        assertThat(overflowResp.claim().appliedAt()).isEqualTo(now);
        assertThat(overflowResp.claim().allocations()).hasSize(2);
        verify(scoreAdjustmentRepository).save(any(ScoreAdjustment.class));

        // Reject already-APPLIED claim
        assertThatThrownBy(() -> promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("уже распределены");

        // Reject foreign claimId
        PromoCodeClaim foreignClaim = PromoCodeClaim.builder()
                .id(UUID.randomUUID())
                .promoCode(addLab)
                .studentId(UUID.randomUUID())
                .status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(BigDecimal.ONE)
                .build();
        when(promoCodeClaimRepository.findByIdForUpdate(foreignClaim.getId())).thenReturn(Optional.of(foreignClaim));
        assertThatThrownBy(() -> promoCodeService.applyTarget(userId, foreignClaim.getId(), new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Недостаточно прав");
    }

    @Test
    @DisplayName("6. applyTarget for ADD_KT: normal allocation and cross-category transfer when all KTs full/unconfigured")
    void applyTargetForAddKt() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(10, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);

        PromoCode addKt = PromoCode.builder()
                .id(UUID.randomUUID()).code("KT4").modifierType(PromoModifierType.ADD_KT)
                .value(new BigDecimal("4.00")).maxUses(5).usedCount(1).build();
        UUID claimId = UUID.randomUUID();
        PromoCodeClaim claim = PromoCodeClaim.builder()
                .id(claimId)
                .promoCode(addKt)
                .studentId(studentId)
                .claimedAt(now.minusSeconds(60))
                .status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(new BigDecimal("4.00"))
                .appliedDelta(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .build();
        when(promoCodeClaimRepository.findByIdForUpdate(claimId)).thenReturn(Optional.of(claim));

        StudentLotteryBalancesDto ktAvailable = buildBalances(10, new double[8], fullArray(10, 8),
                new double[]{23, 0, 0, 0}, new double[]{25, 0, 0, 0}, null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(ktAvailable);

        ApplyPromoTargetResponse step1 = promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.KT));
        assertThat(step1.claim().status()).isEqualTo(PromoCodeClaimStatus.PENDING_TARGET);
        assertThat(step1.claim().remainingValue()).isEqualByComparingTo("2.00");
        verify(lotteryService).applyKtMutation(student, 1, 25.0);

        // Now KT1 is full and KTs 2..4 are unconfigured -> cross-category transfer to LAB allowed
        StudentLotteryBalancesDto ktFull = buildBalances(10, new double[8], fullArray(10, 8),
                new double[]{25, 0, 0, 0}, new double[]{25, 0, 0, 0}, null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(ktFull);
        when(lotteryService.applyLabMutation(eq(student), eq(2), eq(2.0), eq(false), eq(LabHistorySource.PROMO_CODE), any()))
                .thenReturn(2.0);

        ApplyPromoTargetResponse step2 = promoCodeService.applyTarget(userId, claimId, new ApplyPromoTargetRequest(2, LotteryStakeSource.LAB));
        assertThat(step2.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(step2.claim().remainingValue()).isEqualByComparingTo("0");
        assertThat(step2.claim().allocations()).hasSize(2);
    }

    @Test
    @DisplayName("7. SUB_LAB and SUB_KT deduct greedily across multiple shuffled non-zero slots; 0 balance succeeds cleanly")
    void subLabAndSubKtRandomDeduction() {
        promoCodeService.setRandom(new Random(42));
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(0, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        when(lotteryService.buildBalances(student, ctx))
                .thenReturn(buildBalances(0, new double[8], fullArray(10, 8), new double[]{1.5, 2.0, 0, 0}, new double[]{25, 25, 25, 25}, null));

        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(2.0).build();
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(3.0).build();
        StudentLab lab3 = StudentLab.builder().student(student).labNumber(3).score(0.0).build();
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab1, lab2, lab3));
        when(lotteryService.applyLabMutation(eq(student), anyInt(), anyDouble(), eq(true), eq(LabHistorySource.PROMO_CODE), any()))
                .thenAnswer(inv -> inv.getArgument(2));

        PromoCode subLab = PromoCode.builder()
                .id(UUID.randomUUID()).code("SLAB4").modifierType(PromoModifierType.SUB_LAB)
                .value(new BigDecimal("4.00")).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("SLAB4")).thenReturn(Optional.of(subLab));

        RedeemPromoCodeResponse rLab = promoCodeService.redeemCode(userId, "SLAB4");
        assertThat(rLab.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(rLab.claim().appliedDelta()).isEqualByComparingTo("-4.00");
        assertThat(rLab.claim().allocations()).hasSize(2);
        assertThat(rLab.claim().allocations())
                .extracting(LotteryAllocation::slot)
                .containsExactlyInAnyOrder(1, 2)
                .doesNotContain(3);
        double sumLab = rLab.claim().allocations().stream().mapToDouble(LotteryAllocation::delta).sum();
        assertThat(sumLab).isEqualTo(-4.0);

        // SUB_KT greedy deduction across KT1 (1.5) and KT2 (2.0) for penalty 3.0
        PromoCode subKt = PromoCode.builder()
                .id(UUID.randomUUID()).code("SKT3").modifierType(PromoModifierType.SUB_KT)
                .value(new BigDecimal("3.00")).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("SKT3")).thenReturn(Optional.of(subKt));

        RedeemPromoCodeResponse rKt = promoCodeService.redeemCode(userId, "SKT3");
        assertThat(rKt.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(rKt.claim().appliedDelta()).isEqualByComparingTo("-3.00");
        assertThat(rKt.claim().allocations()).hasSize(2);
        assertThat(rKt.claim().allocations())
                .extracting(LotteryAllocation::slot)
                .containsExactlyInAnyOrder(1, 2);
        double sumKt = rKt.claim().allocations().stream().mapToDouble(LotteryAllocation::delta).sum();
        assertThat(sumKt).isEqualTo(-3.0);

        // Zero-balance SUB_LAB succeeds cleanly with appliedDelta=0, empty allocations
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab3));
        PromoCode subLabZero = PromoCode.builder()
                .id(UUID.randomUUID()).code("SLABZ").modifierType(PromoModifierType.SUB_LAB)
                .value(new BigDecimal("5.00")).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("SLABZ")).thenReturn(Optional.of(subLabZero));

        RedeemPromoCodeResponse rZero = promoCodeService.redeemCode(userId, "SLABZ");
        assertThat(rZero.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(rZero.claim().appliedDelta()).isEqualByComparingTo("0");
        assertThat(rZero.claim().allocations()).isEmpty();
        assertThat(rZero.message()).contains("в лабораторных 0 баллов");
    }

    @Test
    @DisplayName("8. Legacy promo code redemption creates APPLIED claim without ScoreAdjustment")
    void legacyPromoCodeRedemptionCreatesAppliedClaimOnly() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(10, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        when(lotteryService.buildBalances(student, ctx))
                .thenReturn(buildBalances(10, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), null));

        PromoCode legacy = PromoCode.builder()
                .id(UUID.randomUUID()).code("OLD50").modifierType(PromoModifierType.FIXED_ADD)
                .value(BigDecimal.valueOf(50)).maxUses(5).usedCount(0).build();
        when(promoCodeRepository.findByCodeForUpdate("OLD50")).thenReturn(Optional.of(legacy));

        RedeemPromoCodeResponse resp = promoCodeService.redeemCode(userId, "OLD50");
        assertThat(resp.accepted()).isTrue();
        assertThat(resp.bonusPoints()).isEqualTo(50);
        assertThat(resp.claim().status()).isEqualTo(PromoCodeClaimStatus.APPLIED);
        assertThat(resp.claim().appliedAt()).isEqualTo(now);
        verify(scoreAdjustmentRepository, never()).save(any(ScoreAdjustment.class));
    }

    @Test
    @DisplayName("9. getStudentState returns balances, pendingClaims (ASC), and history (DESC)")
    void getStudentStateReturnsSortedPendingAndHistory() {
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(42, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        StudentLotteryBalancesDto balances = buildBalances(42, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), 4);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(balances);

        PromoCode p1 = PromoCode.builder().id(UUID.randomUUID()).code("P1").modifierType(PromoModifierType.ADD_LAB).value(BigDecimal.ONE).build();
        PromoCode p2 = PromoCode.builder().id(UUID.randomUUID()).code("P2").modifierType(PromoModifierType.ADD_KT).value(BigDecimal.TEN).build();
        PromoCode p3 = PromoCode.builder().id(UUID.randomUUID()).code("P3").modifierType(PromoModifierType.ADD_CTF).value(BigDecimal.TEN).build();

        PromoCodeClaim newest = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(p2).studentId(studentId)
                .claimedAt(now.minusSeconds(10)).status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(BigDecimal.TEN).allocations(List.of()).build();
        PromoCodeClaim middle = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(p3).studentId(studentId)
                .claimedAt(now.minusSeconds(50)).status(PromoCodeClaimStatus.APPLIED)
                .appliedAt(now.minusSeconds(50)).remainingValue(BigDecimal.ZERO).allocations(List.of()).build();
        PromoCodeClaim oldest = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(p1).studentId(studentId)
                .claimedAt(now.minusSeconds(100)).status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(BigDecimal.ONE).allocations(List.of()).build();

        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCodeOrderByClaimedAtDesc(studentId))
                .thenReturn(List.of(newest, middle, oldest));

        StudentPromoStateDto state = promoCodeService.getStudentState(userId);
        assertThat(state.balances()).isEqualTo(balances);
        assertThat(state.history()).extracting(PromoCodeClaimDto::code).containsExactly("P2", "P3", "P1");
        assertThat(state.pendingClaims()).extracting(PromoCodeClaimDto::code).containsExactly("P1", "P2");
    }

    @Test
    @DisplayName("10. applyTarget fails closed on PENDING_TARGET claim with null or zero remainingValue")
    void applyTargetFailsClosedWhenRemainingValueIsMissingOrZero() {
        when(studentRepository.findByUserIdWithLock(userId)).thenReturn(Optional.of(student));
        LotteryService.CtfContext ctx = new LotteryService.CtfContext(20, compId);
        when(lotteryService.computeCtfContext(student)).thenReturn(ctx);
        StudentLotteryBalancesDto balances = buildBalances(20, new double[8], fullArray(10, 8), new double[4], fullArray(25, 4), null);
        when(lotteryService.buildBalances(student, ctx)).thenReturn(balances);

        PromoCode addLab = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("LAB5")
                .modifierType(PromoModifierType.ADD_LAB)
                .value(new BigDecimal("5.00"))
                .maxUses(5)
                .usedCount(1)
                .build();

        UUID zeroClaimId = UUID.randomUUID();
        PromoCodeClaim zeroRemaining = PromoCodeClaim.builder()
                .id(zeroClaimId)
                .promoCode(addLab)
                .studentId(studentId)
                .claimedAt(now.minusSeconds(60))
                .status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(BigDecimal.ZERO)
                .appliedDelta(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .build();
        when(promoCodeClaimRepository.findByIdForUpdate(zeroClaimId)).thenReturn(Optional.of(zeroRemaining));

        assertThatThrownBy(() -> promoCodeService.applyTarget(userId, zeroClaimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Остаток баллов по промокоду уже распределён");

        UUID nullClaimId = UUID.randomUUID();
        PromoCodeClaim nullRemaining = PromoCodeClaim.builder()
                .id(nullClaimId)
                .promoCode(addLab)
                .studentId(studentId)
                .claimedAt(now.minusSeconds(60))
                .status(PromoCodeClaimStatus.PENDING_TARGET)
                .remainingValue(null)
                .appliedDelta(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .build();
        when(promoCodeClaimRepository.findByIdForUpdate(nullClaimId)).thenReturn(Optional.of(nullRemaining));

        assertThatThrownBy(() -> promoCodeService.applyTarget(userId, nullClaimId, new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Остаток баллов по промокоду уже распределён");

        verify(lotteryService, never()).applyLabMutation(any(), anyInt(), anyDouble(), anyBoolean(), any(), any());
        verify(lotteryService, never()).applyKtMutation(any(), anyInt(), anyDouble());
    }
}
