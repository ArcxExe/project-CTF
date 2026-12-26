package com.arcx.ctfplatform.modifiers.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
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
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Random;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PromoCodeService {

    private static final double EPSILON = 0.005;

    private final PromoCodeRepository promoCodeRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final StudentRepository studentRepository;
    private final StudentLabRepository studentLabRepository;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final LotteryService lotteryService;
    private final LeaderboardService leaderboardService;
    private final TimeProvider timeProvider;

    private Random random = new SecureRandom();

    public void setRandom(Random random) {
        this.random = random != null ? random : new SecureRandom();
    }

    @Transactional
    public PromoCode claimCode(UUID userId, String code) {
        return redeemInternal(userId, code).promo();
    }

    @Transactional
    public RedeemPromoCodeResponse redeemCode(UUID userId, String code) {
        return redeemInternal(userId, code).response();
    }

    private record RedeemOutcome(PromoCode promo, RedeemPromoCodeResponse response) {}

    private RedeemOutcome redeemInternal(UUID userId, String code) {
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("Промокод не найден или введён неверно");
        }
        String normalizedCode = code.trim().toUpperCase(Locale.ROOT);

        Student student = resolveEligibleStudentWithLock(userId);

        PromoCode promo = promoCodeRepository.findByCodeForUpdate(normalizedCode)
                .or(() -> promoCodeRepository.findByCode(normalizedCode))
                .orElseThrow(() -> new IllegalArgumentException("Промокод не найден или введён неверно"));

        if (promoCodeClaimRepository.existsByPromoCodeIdAndStudentId(promo.getId(), student.getId())) {
            throw new IllegalStateException("Вы уже использовали этот промокод ранее");
        }

        Instant now = timeProvider.now();
        if (promo.getExpiresAt() != null && !promo.getExpiresAt().isAfter(now)) {
            throw new IllegalStateException("Срок действия этого промокода истёк");
        }
        if (promo.getUsedCount() >= promo.getMaxUses()) {
            throw new IllegalStateException("Лимит использований этого промокода исчерпан");
        }

        promo.setUsedCount(promo.getUsedCount() + 1);
        PromoCode saved = promoCodeRepository.save(promo);

        PromoModifierType type = saved.getModifierType();
        BigDecimal value = saved.getValue() != null ? saved.getValue() : BigDecimal.ZERO;

        PromoCodeClaim claim = PromoCodeClaim.builder()
                .promoCode(saved)
                .studentId(student.getId())
                .claimedAt(now)
                .status(PromoCodeClaimStatus.APPLIED)
                .remainingValue(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .build();

        int bonusPoints = 0;
        String message;

        switch (type) {
            case FIXED_ADD -> {
                int val = value.intValue();
                bonusPoints = val;
                claim.setAppliedAt(now);
                message = "Промокод активирован: +" + val + " баллов!";
            }
            case FIXED_SUB -> {
                int val = value.intValue();
                claim.setAppliedAt(now);
                message = "Промокод активирован: -" + val + " баллов.";
            }
            case DOUBLE_COEFF -> {
                claim.setAppliedAt(now);
                message = "Промокод активирован: ваши баллы удвоены!";
            }
            case TEMP_MULTIPLIER -> {
                int val = value.intValue();
                int mult = val > 0 ? val : 2;
                claim.setAppliedAt(now);
                message = "Промокод активирован: применён множитель x" + mult + "!";
            }
            case ADD_CTF -> {
                LotteryService.CtfContext ctx = lotteryService.computeCtfContext(student);
                int addPts = Math.max(1, value.setScale(0, RoundingMode.HALF_UP).intValue());
                int prev = ctx.ctfScore();
                int next = prev + addPts;
                scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                        .studentId(student.getId())
                        .competitionId(ctx.activeCompId())
                        .points(addPts)
                        .reason("Промокод " + saved.getCode())
                        .build());
                claim.setAppliedDelta(BigDecimal.valueOf(addPts));
                claim.setPreviousValue(BigDecimal.valueOf(prev));
                claim.setNewValue(BigDecimal.valueOf(next));
                claim.setAllocations(new ArrayList<>(List.of(
                        new LotteryAllocation(LotteryStakeSource.CTF, null, addPts, prev, next))));
                claim.setAppliedAt(now);
                bonusPoints = addPts;
                message = "Промокод активирован: +" + addPts + " баллов CTF!";
            }
            case SUB_CTF -> {
                LotteryService.CtfContext ctx = lotteryService.computeCtfContext(student);
                int prev = ctx.ctfScore();
                int req = Math.max(1, value.setScale(0, RoundingMode.HALF_UP).intValue());
                int subPts = Math.min(Math.max(0, prev), req);
                int next = prev - subPts;
                if (subPts > 0) {
                    scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                            .studentId(student.getId())
                            .competitionId(ctx.activeCompId())
                            .points(-subPts)
                            .reason("Штраф по промокоду " + saved.getCode())
                            .build());
                    claim.setAllocations(new ArrayList<>(List.of(
                            new LotteryAllocation(LotteryStakeSource.CTF, null, -subPts, prev, next))));
                }
                claim.setAppliedDelta(BigDecimal.valueOf(-subPts));
                claim.setPreviousValue(BigDecimal.valueOf(prev));
                claim.setNewValue(BigDecimal.valueOf(next));
                claim.setAppliedAt(now);
                message = subPts > 0
                        ? "Промокод активирован: -" + subPts + " баллов CTF."
                        : "Промокод активирован, но списать нечего — баланс CTF равен 0.";
            }
            case EXAM_GRADE -> {
                int grade = Math.max(2, Math.min(5, value.setScale(0, RoundingMode.HALF_UP).intValue()));
                Integer prev = student.getExamScore();
                if (prev == null || grade > prev) {
                    student.setExamScore(grade);
                    studentRepository.save(student);
                }
                int effective = (prev != null && prev > grade) ? prev : grade;
                int delta = (prev == null) ? effective : (effective - prev);
                claim.setPreviousValue(prev != null ? BigDecimal.valueOf(prev) : null);
                claim.setNewValue(BigDecimal.valueOf(effective));
                claim.setAppliedDelta(BigDecimal.valueOf(delta));
                claim.setAppliedAt(now);
                if (prev == null) {
                    message = "Промокод активирован: выставлена оценка за экзамен " + effective + "!";
                } else if (grade > prev) {
                    message = "Промокод активирован: оценка за экзамен повышена с " + prev + " до " + effective + "!";
                } else {
                    message = "Промокод активирован: текущая оценка " + prev + " выше или равна " + grade + ", сохранена оценка " + prev + ".";
                }
            }
            case ADD_LAB, ADD_KT -> {
                claim.setStatus(PromoCodeClaimStatus.PENDING_TARGET);
                claim.setRemainingValue(value);
                claim.setAppliedDelta(BigDecimal.ZERO);
                claim.setAppliedAt(null);
                message = type == PromoModifierType.ADD_LAB
                        ? "Промокод активирован! Распределите +" + formatNumber(value.doubleValue()) + " баллов по лабораторным работам."
                        : "Промокод активирован! Распределите +" + formatNumber(value.doubleValue()) + " баллов по контрольным точкам.";
            }
            case SUB_LAB -> {
                double remaining = value.doubleValue();
                double totalDeducted = 0.0;
                List<LotteryAllocation> allocations = new ArrayList<>();
                List<StudentLab> eligibleLabs = new ArrayList<>(
                        studentLabRepository.findAllByStudentId(student.getId()).stream()
                                .filter(lab -> lab != null && lab.getScore() > EPSILON)
                                .toList()
                );
                Collections.shuffle(eligibleLabs, random);

                for (StudentLab lab : eligibleLabs) {
                    if (remaining <= EPSILON) {
                        break;
                    }
                    double prev = roundToTwoDecimals(lab.getScore());
                    double deduct = roundToTwoDecimals(Math.min(prev, remaining));
                    if (deduct <= EPSILON) {
                        continue;
                    }
                    double desired = roundToTwoDecimals(Math.max(0.0, prev - deduct));
                    double newScore = lotteryService.applyLabMutation(
                            student,
                            lab.getLabNumber(),
                            desired,
                            true,
                            LabHistorySource.PROMO_CODE,
                            "Штраф по промокоду " + saved.getCode()
                    );
                    double actualDelta = roundToTwoDecimals(newScore - prev);
                    allocations.add(new LotteryAllocation(
                            LotteryStakeSource.LAB, lab.getLabNumber(), actualDelta, prev, newScore));
                    double absDelta = Math.abs(actualDelta);
                    totalDeducted = roundToTwoDecimals(totalDeducted + absDelta);
                    remaining = roundToTwoDecimals(Math.max(0.0, remaining - absDelta));
                }

                claim.setAllocations(allocations);
                claim.setRemainingValue(BigDecimal.ZERO);
                claim.setAppliedDelta(totalDeducted > EPSILON
                        ? BigDecimal.valueOf(roundToTwoDecimals(-totalDeducted))
                        : BigDecimal.ZERO);
                claim.setAppliedAt(now);
                if (!allocations.isEmpty()) {
                    LotteryAllocation last = allocations.get(allocations.size() - 1);
                    claim.setPreviousValue(BigDecimal.valueOf(last.previousValue()));
                    claim.setNewValue(BigDecimal.valueOf(last.newValue()));
                    message = "Промокод активирован: списано -" + formatNumber(totalDeducted) + " баллов из лабораторных работ.";
                } else {
                    message = "Промокод активирован, но списать нечего — в лабораторных 0 баллов";
                }
            }
            case SUB_KT -> {
                LotteryService.CtfContext ctx = lotteryService.computeCtfContext(student);
                StudentLotteryBalancesDto currentBalances = lotteryService.buildBalances(student, ctx);
                double remaining = value.doubleValue();
                double totalDeducted = 0.0;
                List<LotteryAllocation> allocations = new ArrayList<>();
                List<StudentLotteryBalancesDto.KtBalanceDto> eligibleKts = new ArrayList<>(
                        currentBalances.kts().stream()
                                .filter(kt -> kt.current() > EPSILON)
                                .toList()
                );
                Collections.shuffle(eligibleKts, random);

                for (StudentLotteryBalancesDto.KtBalanceDto kt : eligibleKts) {
                    if (remaining <= EPSILON) {
                        break;
                    }
                    double prev = roundToTwoDecimals(kt.current());
                    double deduct = roundToTwoDecimals(Math.min(prev, remaining));
                    if (deduct <= EPSILON) {
                        continue;
                    }
                    double newScore = roundToTwoDecimals(Math.max(0.0, prev - deduct));
                    lotteryService.applyKtMutation(student, kt.slot(), newScore);
                    double actualDelta = roundToTwoDecimals(newScore - prev);
                    allocations.add(new LotteryAllocation(
                            LotteryStakeSource.KT, kt.slot(), actualDelta, prev, newScore));
                    double absDelta = Math.abs(actualDelta);
                    totalDeducted = roundToTwoDecimals(totalDeducted + absDelta);
                    remaining = roundToTwoDecimals(Math.max(0.0, remaining - absDelta));
                }

                claim.setAllocations(allocations);
                claim.setRemainingValue(BigDecimal.ZERO);
                claim.setAppliedDelta(totalDeducted > EPSILON
                        ? BigDecimal.valueOf(roundToTwoDecimals(-totalDeducted))
                        : BigDecimal.ZERO);
                claim.setAppliedAt(now);
                if (!allocations.isEmpty()) {
                    LotteryAllocation last = allocations.get(allocations.size() - 1);
                    claim.setPreviousValue(BigDecimal.valueOf(last.previousValue()));
                    claim.setNewValue(BigDecimal.valueOf(last.newValue()));
                    message = "Промокод активирован: списано -" + formatNumber(totalDeducted) + " баллов из контрольных точек.";
                } else {
                    message = "Промокод активирован, но списать нечего — в контрольных точках 0 баллов";
                }
            }
            default -> throw new IllegalStateException("Неподдерживаемый тип промокода: " + type);
        }

        PromoCodeClaim savedClaim = promoCodeClaimRepository.save(claim);
        leaderboardService.broadcastUpdate();

        StudentLotteryBalancesDto balances = loadBalances(student);
        RedeemPromoCodeResponse response = new RedeemPromoCodeResponse(
                true,
                message,
                bonusPoints,
                0,
                toClaimDto(savedClaim, student),
                balances
        );
        return new RedeemOutcome(saved, response);
    }

    @Transactional
    public ApplyPromoTargetResponse applyTarget(UUID userId, UUID claimId, ApplyPromoTargetRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Укажите цель для применения промокода");
        }
        Student student = resolveEligibleStudentWithLock(userId);
        PromoCodeClaim claim = promoCodeClaimRepository.findByIdForUpdate(claimId)
                .orElseThrow(() -> new NoSuchElementException("Запись активации промокода не найдена"));

        if (!Objects.equals(claim.getStudentId(), student.getId())) {
            throw new IllegalStateException("Недостаточно прав для применения этого промокода");
        }
        if (claim.getStatus() != PromoCodeClaimStatus.PENDING_TARGET) {
            throw new IllegalStateException("Баллы по этому промокоду уже распределены");
        }

        PromoCode promo = claim.getPromoCode();
        PromoModifierType type = promo.getModifierType();
        if (!type.requiresTargetSelection()) {
            throw new IllegalStateException("Для этого промокода не требуется выбор цели");
        }

        LotteryStakeSource nativeSrc = type == PromoModifierType.ADD_LAB ? LotteryStakeSource.LAB : LotteryStakeSource.KT;
        LotteryStakeSource effectiveSource = request.targetSource() != null ? request.targetSource() : nativeSrc;

        LotteryService.CtfContext ctfCtx = lotteryService.computeCtfContext(student);
        StudentLotteryBalancesDto currentBalances = lotteryService.buildBalances(student, ctfCtx);

        if (effectiveSource != nativeSrc) {
            if (type == PromoModifierType.ADD_LAB && hasAvailableLabCapacity(currentBalances)) {
                throw new IllegalArgumentException("Сначала заполните доступные лабораторные работы до максимума");
            }
            if (type == PromoModifierType.ADD_KT && hasAvailableKtCapacity(currentBalances)) {
                throw new IllegalArgumentException("Сначала заполните доступные контрольные точки до максимума");
            }
        }

        if (claim.getRemainingValue() == null || claim.getRemainingValue().doubleValue() <= EPSILON) {
            throw new IllegalStateException("Остаток баллов по промокоду уже распределён");
        }
        double remaining = claim.getRemainingValue().doubleValue();
        Instant now = timeProvider.now();
        Integer targetSlot = request.targetSlot();

        switch (effectiveSource) {
            case LAB -> {
                if (targetSlot == null) {
                    throw new IllegalArgumentException("Выберите лабораторную работу (от 1 до 8)");
                }
                if (targetSlot < 1 || targetSlot > 8) {
                    throw new IllegalArgumentException("Некорректный номер лабораторной работы (допустимы 1–8)");
                }
                StudentLotteryBalancesDto.LabBalanceDto lab = currentBalances.labs().stream()
                        .filter(l -> l.slot() == targetSlot)
                        .findFirst()
                        .orElseThrow(() -> new IllegalArgumentException("Некорректный номер лабораторной работы (допустимы 1–8)"));
                double prev = roundToTwoDecimals(lab.current());
                if (lab.max() - prev <= EPSILON) {
                    throw new IllegalArgumentException("ЛР " + targetSlot + " уже на максимуме");
                }
                double desired = roundToTwoDecimals(Math.min(lab.max(), prev + remaining));
                double newScore = lotteryService.applyLabMutation(
                        student,
                        targetSlot,
                        desired,
                        false,
                        LabHistorySource.PROMO_CODE,
                        "Промокод " + promo.getCode()
                );
                double stepDelta = roundToTwoDecimals(newScore - prev);
                recordStepAndUpdateClaim(claim, LotteryStakeSource.LAB, targetSlot, prev, newScore, stepDelta, remaining, false, now);
            }
            case KT -> {
                if (targetSlot == null) {
                    throw new IllegalArgumentException("Выберите контрольную точку (от 1 до 4)");
                }
                if (targetSlot < 1 || targetSlot > 4) {
                    throw new IllegalArgumentException("Некорректный номер контрольной точки (допустимы 1–4)");
                }
                StudentLotteryBalancesDto.KtBalanceDto kt = currentBalances.kts().stream()
                        .filter(k -> k.slot() == targetSlot)
                        .findFirst()
                        .orElseThrow(() -> new IllegalArgumentException("Некорректный номер контрольной точки (допустимы 1–4)"));
                if (!kt.selectableForAdd() || kt.max() <= 0.0) {
                    throw new IllegalArgumentException("Нельзя начислить баллы на КТ " + targetSlot + ": контрольная точка ещё не настроена");
                }
                double prev = roundToTwoDecimals(kt.current());
                if (kt.max() - prev <= EPSILON) {
                    throw new IllegalArgumentException("КТ " + targetSlot + " уже на максимуме");
                }
                double newScore = roundToTwoDecimals(Math.min(kt.max(), prev + remaining));
                lotteryService.applyKtMutation(student, targetSlot, newScore);
                double stepDelta = roundToTwoDecimals(newScore - prev);
                recordStepAndUpdateClaim(claim, LotteryStakeSource.KT, targetSlot, prev, newScore, stepDelta, remaining, false, now);
            }
            case CTF -> {
                int addPts = Math.max(1, (int) Math.round(remaining));
                int prev = ctfCtx.ctfScore();
                int next = prev + addPts;
                scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                        .studentId(student.getId())
                        .competitionId(ctfCtx.activeCompId())
                        .points(addPts)
                        .reason("Промокод " + promo.getCode() + " (перенос остатка)")
                        .build());
                recordStepAndUpdateClaim(claim, LotteryStakeSource.CTF, null, prev, next, addPts, remaining, true, now);
            }
        }

        PromoCodeClaim savedClaim = promoCodeClaimRepository.save(claim);
        leaderboardService.broadcastUpdate();
        StudentLotteryBalancesDto updatedBalances = loadBalances(student);
        return new ApplyPromoTargetResponse(toClaimDto(savedClaim, student), updatedBalances);
    }

    @Transactional(readOnly = true)
    public StudentPromoStateDto getStudentState(UUID userId) {
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));

        List<PromoCodeClaim> allClaims = promoCodeClaimRepository.findAllByStudentIdWithPromoCodeOrderByClaimedAtDesc(student.getId());
        List<PromoCodeClaimDto> history = allClaims.stream()
                .map(c -> toClaimDto(c, student))
                .toList();

        List<PromoCodeClaimDto> pendingClaims = allClaims.stream()
                .filter(c -> c.getStatus() == PromoCodeClaimStatus.PENDING_TARGET)
                .sorted(Comparator.comparing(PromoCodeClaim::getClaimedAt))
                .map(c -> toClaimDto(c, student))
                .toList();

        StudentLotteryBalancesDto balances = loadBalances(student);
        return new StudentPromoStateDto(balances, pendingClaims, history);
    }

    private Student resolveEligibleStudentWithLock(UUID userId) {
        Student student = studentRepository.findByUserIdWithLock(userId)
                .orElseThrow(() -> new IllegalArgumentException("Профиль студента не найден"));

        if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION
                || student.getStatus() == StudentStatus.BLOCKED
                || student.getStatus() == StudentStatus.DISQUALIFIED) {
            throw new IllegalStateException("Активация промокодов недоступна до подтверждения учётной записи");
        }
        return student;
    }

    private void recordStepAndUpdateClaim(
            PromoCodeClaim claim,
            LotteryStakeSource targetSource,
            Integer targetSlot,
            double prev,
            double newScore,
            double stepDelta,
            double remaining,
            boolean consumeAllRemaining,
            Instant now
    ) {
        List<LotteryAllocation> allocations = claim.getAllocations() != null
                ? new ArrayList<>(claim.getAllocations())
                : new ArrayList<>();
        allocations.add(new LotteryAllocation(targetSource, targetSlot, stepDelta, prev, newScore));
        claim.setAllocations(allocations);

        double prevCumulative = claim.getAppliedDelta() != null ? claim.getAppliedDelta().doubleValue() : 0.0;
        claim.setAppliedDelta(BigDecimal.valueOf(roundToTwoDecimals(prevCumulative + stepDelta)).setScale(2, RoundingMode.HALF_UP));
        claim.setPreviousValue(BigDecimal.valueOf(prev).setScale(2, RoundingMode.HALF_UP));
        claim.setNewValue(BigDecimal.valueOf(newScore).setScale(2, RoundingMode.HALF_UP));

        double nextRemaining = consumeAllRemaining
                ? 0.0
                : roundToTwoDecimals(Math.max(0.0, remaining - Math.abs(stepDelta)));
        if (nextRemaining <= EPSILON) {
            claim.setRemainingValue(BigDecimal.ZERO);
            claim.setStatus(PromoCodeClaimStatus.APPLIED);
            claim.setAppliedAt(now);
        } else {
            claim.setRemainingValue(BigDecimal.valueOf(nextRemaining).setScale(2, RoundingMode.HALF_UP));
            claim.setStatus(PromoCodeClaimStatus.PENDING_TARGET);
        }
    }

    private boolean hasAvailableLabCapacity(StudentLotteryBalancesDto balances) {
        return balances.labs().stream().anyMatch(lab -> lab.max() - lab.current() > EPSILON);
    }

    private boolean hasAvailableKtCapacity(StudentLotteryBalancesDto balances) {
        return balances.kts().stream().anyMatch(kt -> kt.selectableForAdd() && kt.max() - kt.current() > EPSILON);
    }

    private StudentLotteryBalancesDto loadBalances(Student student) {
        LotteryService.CtfContext ctx = lotteryService.computeCtfContext(student);
        return lotteryService.buildBalances(student, ctx);
    }

    private PromoCodeClaimDto toClaimDto(PromoCodeClaim claim, Student student) {
        PromoCode promo = claim.getPromoCode();
        String groupName = (student != null && student.getAcademicGroup() != null)
                ? student.getAcademicGroup().getName()
                : null;
        String studentName = student != null ? student.getFullName() : "Студент";
        return new PromoCodeClaimDto(
                claim.getId(),
                promo != null ? promo.getId() : null,
                promo != null ? promo.getCode() : null,
                promo != null ? promo.getModifierType() : null,
                promo != null ? promo.getValue() : null,
                claim.getStudentId(),
                studentName,
                groupName,
                claim.getClaimedAt(),
                claim.getAppliedAt(),
                claim.getStatus(),
                claim.getRemainingValue(),
                claim.getAppliedDelta(),
                claim.getPreviousValue(),
                claim.getNewValue(),
                claim.getAllocations() != null ? List.copyOf(claim.getAllocations()) : List.of()
        );
    }

    private static double roundToTwoDecimals(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String formatNumber(double value) {
        DecimalFormat df = new DecimalFormat("0.##", DecimalFormatSymbols.getInstance(Locale.US));
        return df.format(value);
    }
}
