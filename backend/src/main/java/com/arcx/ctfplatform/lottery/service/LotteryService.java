package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.lottery.dto.AdminForceApplyRequest;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryStateDto;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryToggleRequest;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryUpdateRequest;
import com.arcx.ctfplatform.lottery.dto.LotteryApplyTargetRequest;
import com.arcx.ctfplatform.lottery.dto.LotteryConfigDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRewardDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRewardInputDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinRequest;
import com.arcx.ctfplatform.lottery.dto.LotterySpinResultDto;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryStateDto;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryConfig;
import com.arcx.ctfplatform.lottery.entity.LotteryReward;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.repository.LotteryConfigRepository;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotteryRewardRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class LotteryService {

    public static final short CONFIG_ID = 1;
    public static final Duration PENALTY_TARGET_DEADLINE = Duration.ofMinutes(10);
    private static final int DEFAULT_ADMIN_SPINS_LIMIT = 100;
    private static final int MAX_ADMIN_SPINS_LIMIT = 500;
    private static final int STUDENT_HISTORY_LIMIT = 30;

    private final LotteryConfigRepository configRepository;
    private final LotteryRewardRepository rewardRepository;
    private final LotterySpinRepository spinRepository;
    private final StudentRepository studentRepository;
    private final UserRepository userRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final StudentLabRepository studentLabRepository;
    private final LabScoreRepository labScoreRepository;
    private final LabScoreService labScoreService;
    private final AttemptRepository attemptRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final LeaderboardService leaderboardService;
    private final TimeProvider timeProvider;

    private final BlackjackRoundRepository blackjackRounds;
    private final CrashRoundRepository crashRounds;

    public static final String PENDING_DROP_MESSAGE = "Сначала выберите работу для награды в CTF-drop";

    public void requireNoFlight(Student student) {
        if (crashRounds.existsByStudentIdAndFinishedAtIsNull(student.getId()))
            throw new IllegalStateException("Сначала завершите полёт во вкладке «Ракета»");
    }

    public boolean hasPendingDrop(UUID studentId) {
        return jdbcTemplate != null && Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "select exists(select 1 from ctf_drop_openings where student_id=? and pending)",
                Boolean.class, studentId));
    }

    public void requireNoPendingDrop(Student student) {
        if (hasPendingDrop(student.getId())) {
            throw new IllegalStateException(PENDING_DROP_MESSAGE);
        }
    }

    @Autowired(required = false)
    private QuizQuestionRepository quizQuestionRepository;

    @Autowired(required = false)
    private CompetitionRepository competitionRepository;

    @Autowired(required = false)
    private AuditService auditService;

    @Autowired(required = false)
    private JdbcTemplate jdbcTemplate;

    private Random random = new SecureRandom();

    public void setRandom(Random random) {
        this.random = random != null ? random : new SecureRandom();
    }

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setCompetitionRepository(CompetitionRepository competitionRepository) {
        this.competitionRepository = competitionRepository;
    }

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    public void setJdbcTemplate(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    // --- Admin API ---

    @Transactional(readOnly = true)
    public AdminLotteryStateDto getAdminState(AdminHistory.Filter filter) {
        LotteryConfig config = getOrCreateDefaultConfig(false);
        List<LotteryReward> rewards = rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc();
        var spins = spinRepository.findAll(HistorySearch.<LotterySpin>matching(filter), HistorySearch.page(filter));
        return new AdminLotteryStateDto(
                toConfigDto(config),
                toRewardDtos(rewards),
                toSpinDtos(spins.getContent()),
                new AdminHistory(spins.getTotalElements(), spins.getSize(), spinRepository.historyPlayers())
        );
    }

    @Transactional
    public AdminLotteryStateDto updateAdminConfig(AdminLotteryUpdateRequest req, User actor) {
        validateAdminUpdateRequest(req);

        LotteryConfig config = getOrCreateDefaultConfig(true);
        config.setEnabled(req.enabled());
        config.setTitle(req.title().trim());
        config.setDescription(req.description() != null && !req.description().isBlank() ? req.description().trim() : null);
        config.setAcceptCtf(req.acceptCtf());
        config.setMinBetCtf(req.minBetCtf());
        config.setAcceptLab(req.acceptLab());
        config.setMinBetLab(BigDecimal.valueOf(roundToTwoDecimals(req.minBetLab())));
        config.setAcceptKt(req.acceptKt());
        config.setMinBetKt(BigDecimal.valueOf(roundToTwoDecimals(req.minBetKt())));
        config.setUpdatedBy(actor != null ? actor.getId() : null);
        config.setUpdatedAt(timeProvider.now());
        configRepository.save(config);

        List<LotteryReward> existingRewards = rewardRepository.findAllByOrderBySortOrderAscCreatedAtAsc();
        Map<UUID, LotteryReward> existingById = existingRewards.stream()
                .filter(r -> r.getId() != null)
                .collect(Collectors.toMap(LotteryReward::getId, r -> r, (a, b) -> a));

        Set<UUID> keptIds = new HashSet<>();
        List<LotteryReward> toSave = new ArrayList<>();
        int index = 0;
        for (LotteryRewardInputDto input : req.rewards()) {
            LotteryReward reward = null;
            if (input.id() != null) {
                reward = existingById.get(input.id());
            }
            if (reward == null) {
                reward = new LotteryReward();
            } else {
                keptIds.add(reward.getId());
            }
            reward.setLabel(input.label().trim());
            reward.setRewardType(input.rewardType());
            reward.setRewardValue(BigDecimal.valueOf(roundToTwoDecimals(input.rewardValue())));
            reward.setWeight(BigDecimal.valueOf(roundToTwoDecimals(input.weight())));
            reward.setColor(input.color().trim());
            reward.setSortOrder(input.sortOrder() != null ? input.sortOrder() : index);
            reward.setActive(true);
            toSave.add(reward);
            index++;
        }

        for (LotteryReward old : existingRewards) {
            if (old.isActive() && !keptIds.contains(old.getId())) {
                old.setActive(false);
                toSave.add(old);
            }
        }

        rewardRepository.saveAll(toSave);

        logAdminAudit(actor, "LOTTERY_CONFIG_UPDATE", "LOTTERY:1",
                String.format(Locale.US, "enabled=%s, rewards=%d", config.isEnabled(), req.rewards().size()));

        return getAdminState(AdminHistory.Filter.ALL);
    }

    @Transactional
    public LotteryConfigDto toggleEnabled(AdminLotteryToggleRequest req, User actor) {
        LotteryConfig config = getOrCreateDefaultConfig(true);
        if (req.enabled()) {
            if (!config.isAcceptCtf() && !config.isAcceptLab() && !config.isAcceptKt()) {
                throw new IllegalArgumentException("Нельзя включить колесо: разрешите хотя бы один источник ставки");
            }
            List<LotteryReward> activeRewards = rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc();
            if (activeRewards.isEmpty()) {
                throw new IllegalArgumentException("Нельзя включить колесо: добавьте хотя бы одну награду");
            }
        }
        config.setEnabled(req.enabled());
        config.setUpdatedBy(actor != null ? actor.getId() : null);
        config.setUpdatedAt(timeProvider.now());
        configRepository.save(config);

        logAdminAudit(actor, "LOTTERY_CONFIG_TOGGLE", "LOTTERY:1", "enabled=" + req.enabled());
        return toConfigDto(config);
    }

    @Transactional(readOnly = true)
    public List<LotterySpinDto> getAdminSpins(UUID studentId, Integer limit) {
        int safeLimit = limit == null ? DEFAULT_ADMIN_SPINS_LIMIT : Math.max(1, Math.min(limit, MAX_ADMIN_SPINS_LIMIT));
        List<LotterySpin> spins = studentId != null
                ? spinRepository.findAllByStudentIdOrderByCreatedAtDesc(studentId, PageRequest.of(0, safeLimit))
                : spinRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(0, safeLimit));
        return toSpinDtos(spins);
    }

    @Transactional
    public LotterySpinDto forceApplyPendingSpin(UUID spinId, AdminForceApplyRequest req, User actor) {
        LotterySpin spin = spinRepository.findById(spinId)
                .orElseThrow(() -> new NoSuchElementException("Запись прокрута не найдена"));
        if (spin.getStatus() != LotterySpinStatus.PENDING_TARGET) {
            throw new IllegalStateException("Этот прокрут уже применён");
        }
        Student student = studentRepository.findByIdWithLock(spin.getStudentId())
                .orElseThrow(() -> new NoSuchElementException("Профиль студента не найден"));

        LotteryStakeSource chosenSource = req != null ? req.targetSource() : null;
        Integer chosenSlot = req != null ? req.targetSlot() : null;
        applyAllRemainingFallback(student, spin, chosenSource, chosenSlot);
        logAdminAudit(actor,
                spin.getRewardType().isPenalty() ? "LOTTERY_PENALTY_FORCE_APPLY" : "LOTTERY_REWARD_FORCE_APPLY",
                "LOTTERY_SPIN:" + spin.getId(),
                String.format(Locale.US, "student=%s, slot=%s, delta=%.2f",
                        student.getId(), spin.getTargetSlot(),
                        spin.getAppliedDelta() != null ? spin.getAppliedDelta().doubleValue() : 0.0));
        broadcastLeaderboardUpdate();
        return toSpinDtos(List.of(spin)).get(0);
    }

    // --- Student API ---

    @Transactional
    public StudentLotteryStateDto getStudentState(Authentication auth) {
        Student student = resolveEligibleStudentWithLock(auth);
        Instant now = timeProvider.now();
        boolean autoApplied = autoApplyExpiredForStudent(student, now);
        if (autoApplied) {
            broadcastLeaderboardUpdate();
        }
        return buildStudentState(student, now);
    }

    @Transactional
    public LotterySpinResultDto spin(Authentication auth, LotterySpinRequest req) {
        if (req == null || req.stakeSource() == null || req.stakeAmount() == null) {
            throw new IllegalArgumentException("Укажите источник и сумму ставки");
        }
        Student student = resolveEligibleStudentWithLock(auth);
        Instant now = timeProvider.now();
        if (autoApplyExpiredForStudent(student, now)) {
            broadcastLeaderboardUpdate();
        }

        LotteryConfig config = getOrCreateDefaultConfig(false);
        if (!config.isEnabled()) {
            throw new IllegalStateException("Лотерейное колесо сейчас отключено преподавателем");
        }

        requireNoFlight(student);
        requireNoPendingDrop(student);
        if (blackjackRounds.existsByStudentIdAndFinishedAtIsNull(student.getId())) {
            throw new IllegalStateException("Сначала завершите раздачу в блэкджеке");
        }
        Optional<LotterySpin> pendingOpt = spinRepository.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET);
        if (pendingOpt.isPresent()) {
            throw new IllegalStateException("Сначала примените выпавшую ранее награду или штраф");
        }

        List<LotteryReward> activeRewards = rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc();
        if (activeRewards.isEmpty()) {
            throw new IllegalStateException("Список наград колеса пуст");
        }

        double stakeAmount = validateAndNormalizeStake(config, req.stakeSource(), req.stakeSlot(), req.stakeAmount());
        double multiplier = computeStakeMultiplier(config, req.stakeSource(), stakeAmount);
        deductStake(student, req.stakeSource(), req.stakeSlot(), stakeAmount);

        int rewardIndex = rollRewardIndex(activeRewards);
        LotteryReward rolled = activeRewards.get(rewardIndex);
        double effectiveValue = computeEffectiveRewardValue(
                rolled.getRewardType(),
                rolled.getRewardValue().doubleValue(),
                multiplier
        );
        String effectiveLabel = formatScaledRewardLabel(
                rolled.getLabel(),
                rolled.getRewardType(),
                effectiveValue,
                multiplier
        );

        LotterySpin spin = LotterySpin.builder()
                .studentId(student.getId())
                .stakeSource(req.stakeSource())
                .stakeSlot(req.stakeSource() == LotteryStakeSource.CTF ? null : req.stakeSlot())
                .stakeAmount(BigDecimal.valueOf(roundToTwoDecimals(stakeAmount)))
                .stakeMultiplier(BigDecimal.valueOf(multiplier))
                .rewardId(rolled.getId())
                .rewardLabel(effectiveLabel)
                .rewardType(rolled.getRewardType())
                .rewardValue(BigDecimal.valueOf(effectiveValue))
                .rewardColor(rolled.getColor())
                .status(LotterySpinStatus.PENDING_TARGET)
                .remainingValue(BigDecimal.ZERO)
                .allocations(new ArrayList<>())
                .createdAt(now)
                .build();

        resolveImmediateOrPendingSpin(student, spin, now);
        spin = spinRepository.save(spin);

        logStudentAudit(student, "LOTTERY_SPIN", "LOTTERY_SPIN:" + spin.getId(),
                String.format(Locale.US, "stake=%s(%s):%.2f, reward=%s(%s:%.2f), status=%s",
                        spin.getStakeSource(), spin.getStakeSlot(), spin.getStakeAmount().doubleValue(),
                        spin.getRewardType(), spin.getRewardLabel(), spin.getRewardValue().doubleValue(),
                        spin.getStatus()));
        broadcastLeaderboardUpdate();

        StudentLotteryStateDto state = buildStudentState(student, now);
        LotterySpinDto spinDto = toSpinDtos(List.of(spin)).get(0);
        return new LotterySpinResultDto(spinDto, rewardIndex, state);
    }

    @Transactional
    public LotterySpinResultDto applyPendingTarget(Authentication auth, UUID spinId, LotteryApplyTargetRequest req) {
        if (req == null) {
            throw new IllegalArgumentException("Укажите цель для применения награды");
        }
        Student student = resolveEligibleStudentWithLock(auth);
        LotterySpin spin = spinRepository.findById(spinId)
                .orElseThrow(() -> new NoSuchElementException("Запись прокрута не найдена"));

        if (!Objects.equals(spin.getStudentId(), student.getId())) {
            throw new IllegalStateException("Недостаточно прав для применения этого прокрута");
        }
        if (spin.getStatus() != LotterySpinStatus.PENDING_TARGET) {
            throw new IllegalStateException("Награда по этому прокруту уже применена");
        }

        LotteryStakeSource nativeSrc = nativeSourceFor(spin.getRewardType());
        LotteryStakeSource effectiveSource = req.targetSource() != null ? req.targetSource() : nativeSrc;
        applyTargetToSpin(student, spin, effectiveSource, req.targetSlot(), false);

        logStudentAudit(student, "LOTTERY_REWARD_APPLY", "LOTTERY_SPIN:" + spin.getId(),
                String.format(Locale.US, "type=%s, source=%s, slot=%s, delta=%.2f",
                        spin.getRewardType(), effectiveSource, spin.getTargetSlot(),
                        spin.getAppliedDelta() != null ? spin.getAppliedDelta().doubleValue() : 0.0));
        broadcastLeaderboardUpdate();

        Instant now = timeProvider.now();
        StudentLotteryStateDto state = buildStudentState(student, now);
        LotterySpinDto spinDto = toSpinDtos(List.of(spin)).get(0);
        return new LotterySpinResultDto(spinDto, -1, state);
    }

    // --- Scheduler ---

    @Transactional
    public int autoApplyExpiredPenalties() {
        Instant now = timeProvider.now();
        List<LotterySpin> expired = spinRepository.findAllByStatusAndTargetDeadlineAtBefore(
                LotterySpinStatus.PENDING_TARGET, now);
        if (expired == null || expired.isEmpty()) {
            return 0;
        }
        int appliedCount = 0;
        for (LotterySpin spin : expired) {
            try {
                Optional<Student> studentOpt = studentRepository.findByIdWithLock(spin.getStudentId());
                if (studentOpt.isEmpty()) {
                    continue;
                }
                LotterySpin fresh = spinRepository.findById(spin.getId()).orElse(null);
                if (fresh == null || fresh.getStatus() != LotterySpinStatus.PENDING_TARGET) {
                    continue;
                }
                Student student = studentOpt.get();
                applyAllRemainingFallback(student, fresh, null, null);
                logStudentAudit(student, "LOTTERY_PENALTY_AUTO_APPLY", "LOTTERY_SPIN:" + fresh.getId(),
                        String.format(Locale.US, "slot=%s, delta=%.2f",
                                fresh.getTargetSlot(),
                                fresh.getAppliedDelta() != null ? fresh.getAppliedDelta().doubleValue() : 0.0));
                appliedCount++;
            } catch (Exception e) {
                log.warn("Failed to auto-apply expired lottery spin {}: {}", spin.getId(), e.getMessage());
            }
        }
        if (appliedCount > 0) {
            broadcastLeaderboardUpdate();
        }
        return appliedCount;
    }

    // --- Internal Logic ---

    private boolean autoApplyExpiredForStudent(Student student, Instant now) {
        Optional<LotterySpin> pendingOpt = spinRepository.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET);
        if (pendingOpt.isEmpty()) {
            return false;
        }
        LotterySpin pending = pendingOpt.get();
        if (pending.getTargetDeadlineAt() == null || !now.isAfter(pending.getTargetDeadlineAt())) {
            return false;
        }
        applyAllRemainingFallback(student, pending, null, null);
        logStudentAudit(student, "LOTTERY_PENALTY_AUTO_APPLY", "LOTTERY_SPIN:" + pending.getId(),
                String.format(Locale.US, "slot=%s, delta=%.2f",
                        pending.getTargetSlot(),
                        pending.getAppliedDelta() != null ? pending.getAppliedDelta().doubleValue() : 0.0));
        return true;
    }

    private void validateAdminUpdateRequest(AdminLotteryUpdateRequest req) {
        if (req.enabled() && !req.acceptCtf() && !req.acceptLab() && !req.acceptKt()) {
            throw new IllegalArgumentException("Нельзя включить колесо: разрешите хотя бы один источник ставки");
        }
        if (req.enabled() && (req.rewards() == null || req.rewards().isEmpty())) {
            throw new IllegalArgumentException("Нельзя включить колесо: добавьте хотя бы одну награду");
        }
        if (req.rewards() != null) {
            for (LotteryRewardInputDto reward : req.rewards()) {
                double val = reward.rewardValue() != null ? reward.rewardValue() : 0.0;
                if (!Double.isFinite(val) || val <= 0.0) {
                    throw new IllegalArgumentException("Значение награды должно быть положительным числом");
                }
                if (reward.rewardType().isCtf() && Math.abs(val - Math.rint(val)) > 1e-9) {
                    throw new IllegalArgumentException("Для наград CTF значение должно быть целым числом");
                }
                if (reward.rewardType() == LotteryRewardType.EXAM_GRADE) {
                    if (Math.abs(val - Math.rint(val)) > 1e-9 || val < 2 || val > 5) {
                        throw new IllegalArgumentException("Оценка за экзамен должна быть целым числом от 2 до 5");
                    }
                }
                if (reward.rewardType().isLab() && val > StudentScoreCalculator.MAX_LAB_SCORE) {
                    throw new IllegalArgumentException("Значение награды ЛР не может превышать 143");
                }
                if (reward.rewardType().isKt() && val > KtScoreCalculator.MAX_MANUAL_KT_SCORE) {
                    throw new IllegalArgumentException("Значение награды КТ не может превышать 100");
                }
                if (reward.weight() == null || !Double.isFinite(reward.weight()) || reward.weight() <= 0.0) {
                    throw new IllegalArgumentException("Вес (шанс) сектора должен быть больше 0");
                }
            }
        }
    }

    private double validateAndNormalizeStake(
            LotteryConfig config,
            LotteryStakeSource source,
            Integer stakeSlot,
            double rawAmount
    ) {
        if (!Double.isFinite(rawAmount) || rawAmount <= 0.0) {
            throw new IllegalArgumentException("Сумма ставки должна быть больше 0");
        }
        double amount = roundToTwoDecimals(rawAmount);
        switch (source) {
            case CTF -> {
                if (!config.isAcceptCtf()) {
                    throw new IllegalArgumentException("Ставки баллами CTF сейчас отключены");
                }
                if (stakeSlot != null) {
                    throw new IllegalArgumentException("Для ставки CTF не нужно выбирать слот");
                }
                if (Math.abs(amount - Math.rint(amount)) > 1e-9) {
                    throw new IllegalArgumentException("Ставка баллами CTF должна быть целым числом");
                }
                if (amount < config.getMinBetCtf()) {
                    throw new IllegalArgumentException("Минимальная ставка CTF: " + config.getMinBetCtf());
                }
            }
            case LAB -> {
                if (!config.isAcceptLab()) {
                    throw new IllegalArgumentException("Ставки баллами лабораторных сейчас отключены");
                }
                if (stakeSlot == null || stakeSlot < 1 || stakeSlot > 8) {
                    throw new IllegalArgumentException("Выберите лабораторную работу (от 1 до 8)");
                }
                double minLab = config.getMinBetLab() != null ? config.getMinBetLab().doubleValue() : 0.01;
                if (amount + 1e-9 < minLab) {
                    throw new IllegalArgumentException("Минимальная ставка для ЛР: " + minLab);
                }
            }
            case KT -> {
                if (!config.isAcceptKt()) {
                    throw new IllegalArgumentException("Ставки баллами КТ сейчас отключены");
                }
                if (stakeSlot == null || stakeSlot < 1 || stakeSlot > 4) {
                    throw new IllegalArgumentException("Выберите контрольную точку (от 1 до 4)");
                }
                double minKt = config.getMinBetKt() != null ? config.getMinBetKt().doubleValue() : 0.01;
                if (amount + 1e-9 < minKt) {
                    throw new IllegalArgumentException("Минимальная ставка для КТ: " + minKt);
                }
            }
        }
        return amount;
    }

    private void deductStake(Student student, LotteryStakeSource source, Integer stakeSlot, double stakeAmount) {
        switch (source) {
            case CTF -> {
                CtfContext ctx = computeCtfContext(student);
                int stakeInt = (int) Math.round(stakeAmount);
                if (ctx.ctfScore() < stakeInt) {
                    throw new IllegalArgumentException("Недостаточно баллов CTF для ставки");
                }
                ScoreAdjustment adj = ScoreAdjustment.builder()
                        .studentId(student.getId())
                        .competitionId(ctx.activeCompId())
                        .points(-stakeInt)
                        .reason("Ставка в лотерее «Додеп»")
                        .build();
                scoreAdjustmentRepository.save(adj);
            }
            case LAB -> {
                int labNum = stakeSlot;
                StudentLab lab = studentLabRepository.findByStudentIdAndLabNumber(student.getId(), labNum)
                        .orElse(null);
                double current = lab != null ? roundToTwoDecimals(lab.getScore()) : 0.0;
                if (current + 1e-9 < stakeAmount) {
                    throw new IllegalArgumentException("Недостаточно баллов на ЛР " + labNum + " для ставки");
                }
                applyLabMutation(student, labNum, current - stakeAmount, true, LabHistorySource.LOTTERY, "Ставка в лотерее «Додеп»");
            }
            case KT -> {
                int ktNum = stakeSlot;
                KtContext ktCtx = computeKtContext(student);
                double current = ktCtx.slotScore(ktNum);
                if (current + 1e-9 < stakeAmount) {
                    throw new IllegalArgumentException("Недостаточно баллов на КТ " + ktNum + " для ставки");
                }
                applyKtMutation(student, ktNum, current - stakeAmount);
            }
        }
    }

    private void resolveImmediateOrPendingSpin(Student student, LotterySpin spin, Instant now) {
        LotteryRewardType type = spin.getRewardType();
        double val = spin.getRewardValue().doubleValue();

        switch (type) {
            case ADD_CTF -> {
                CtfContext ctx = computeCtfContext(student);
                int addPts = Math.max(1, (int) Math.round(val));
                scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                        .studentId(student.getId())
                        .competitionId(ctx.activeCompId())
                        .points(addPts)
                        .reason("Выигрыш в лотерее «Додеп»")
                        .build());
                spin.setStatus(LotterySpinStatus.APPLIED);
                spin.setAppliedDelta(BigDecimal.valueOf(addPts));
                spin.setPreviousValue(BigDecimal.valueOf(ctx.ctfScore()));
                spin.setNewValue(BigDecimal.valueOf(ctx.ctfScore() + addPts));
                spin.setAppliedAt(now);
            }
            case SUB_CTF -> {
                CtfContext ctx = computeCtfContext(student);
                int subPts = Math.min(ctx.ctfScore(), Math.max(1, (int) Math.round(val)));
                if (subPts > 0) {
                    scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                            .studentId(student.getId())
                            .competitionId(ctx.activeCompId())
                            .points(-subPts)
                            .reason("Штраф в лотерее «Додеп»")
                            .build());
                }
                spin.setStatus(LotterySpinStatus.APPLIED);
                spin.setAppliedDelta(BigDecimal.valueOf(-subPts));
                spin.setPreviousValue(BigDecimal.valueOf(ctx.ctfScore()));
                spin.setNewValue(BigDecimal.valueOf(ctx.ctfScore() - subPts));
                spin.setAppliedAt(now);
            }
            case EXAM_GRADE -> {
                int grade = Math.max(2, Math.min(5, (int) Math.round(val)));
                Integer prev = student.getExamScore();
                student.setExamScore(grade);
                studentRepository.save(student);
                spin.setStatus(LotterySpinStatus.APPLIED);
                spin.setAppliedDelta(prev != null ? BigDecimal.valueOf(grade - prev) : BigDecimal.valueOf(grade));
                spin.setPreviousValue(prev != null ? BigDecimal.valueOf(prev) : null);
                spin.setNewValue(BigDecimal.valueOf(grade));
                spin.setAppliedAt(now);
            }
            case ADD_LAB, ADD_KT -> {
                spin.setStatus(LotterySpinStatus.PENDING_TARGET);
                spin.setRemainingValue(spin.getRewardValue());
                spin.setAppliedDelta(BigDecimal.ZERO);
                spin.setTargetDeadlineAt(null);
            }
            case SUB_LAB -> {
                List<StudentLab> labs = studentLabRepository.findAllByStudentId(student.getId());
                boolean hasNonZero = labs.stream().anyMatch(l -> l != null && l.getScore() > 0.005);
                if (!hasNonZero) {
                    spin.setStatus(LotterySpinStatus.APPLIED);
                    spin.setTargetSlot(null);
                    spin.setAppliedDelta(BigDecimal.ZERO);
                    spin.setRemainingValue(BigDecimal.ZERO);
                    spin.setPreviousValue(BigDecimal.ZERO);
                    spin.setNewValue(BigDecimal.ZERO);
                    spin.setAppliedAt(now);
                } else {
                    spin.setStatus(LotterySpinStatus.PENDING_TARGET);
                    spin.setRemainingValue(spin.getRewardValue());
                    spin.setAppliedDelta(BigDecimal.ZERO);
                    spin.setTargetDeadlineAt(now.plus(PENALTY_TARGET_DEADLINE));
                }
            }
            case SUB_KT -> {
                KtContext ktCtx = computeKtContext(student);
                boolean hasNonZero = false;
                for (int i = 1; i <= 4; i++) {
                    if (ktCtx.slotScore(i) > 0.005) {
                        hasNonZero = true;
                        break;
                    }
                }
                if (!hasNonZero) {
                    spin.setStatus(LotterySpinStatus.APPLIED);
                    spin.setTargetSlot(null);
                    spin.setAppliedDelta(BigDecimal.ZERO);
                    spin.setRemainingValue(BigDecimal.ZERO);
                    spin.setPreviousValue(BigDecimal.ZERO);
                    spin.setNewValue(BigDecimal.ZERO);
                    spin.setAppliedAt(now);
                } else {
                    spin.setStatus(LotterySpinStatus.PENDING_TARGET);
                    spin.setRemainingValue(spin.getRewardValue());
                    spin.setAppliedDelta(BigDecimal.ZERO);
                    spin.setTargetDeadlineAt(now.plus(PENALTY_TARGET_DEADLINE));
                }
            }
        }
    }

    private static LotteryStakeSource nativeSourceFor(LotteryRewardType type) {
        if (type == null) {
            return null;
        }
        return switch (type) {
            case ADD_LAB, SUB_LAB -> LotteryStakeSource.LAB;
            case ADD_KT, SUB_KT -> LotteryStakeSource.KT;
            case ADD_CTF, SUB_CTF -> LotteryStakeSource.CTF;
            case EXAM_GRADE -> null;
        };
    }

    private record FallbackTarget(LotteryStakeSource source, Integer slot) {
    }

    private void applyAllRemainingFallback(
            Student student,
            LotterySpin spin,
            LotteryStakeSource firstOptionalSource,
            Integer firstOptionalSlot
    ) {
        LotteryStakeSource nextSource = firstOptionalSource;
        Integer nextSlot = firstOptionalSlot;
        for (int iter = 0; iter < 16 && spin.getStatus() == LotterySpinStatus.PENDING_TARGET; iter++) {
            FallbackTarget chosen = (nextSource != null || nextSlot != null)
                    ? new FallbackTarget(nextSource != null ? nextSource : nativeSourceFor(spin.getRewardType()), nextSlot)
                    : selectFallbackTarget(student, spin.getRewardType());
            nextSource = null;
            nextSlot = null;
            if (chosen == null) {
                spin.setStatus(LotterySpinStatus.APPLIED);
                spin.setRemainingValue(BigDecimal.ZERO);
                spin.setAutoApplied(true);
                if (spin.getAppliedDelta() == null) {
                    spin.setAppliedDelta(BigDecimal.ZERO);
                }
                spin.setAppliedAt(timeProvider.now());
                spinRepository.save(spin);
                break;
            }
            applyTargetToSpin(student, spin, chosen.source(), chosen.slot(), true);
        }
    }

    private void applyTargetToSpin(
            Student student,
            LotterySpin spin,
            LotteryStakeSource targetSource,
            Integer targetSlot,
            boolean autoApplied
    ) {
        LotteryRewardType type = spin.getRewardType();
        if (!type.requiresTargetSelection()) {
            throw new IllegalStateException("Для этой награды не требуется выбор цели");
        }
        LotteryStakeSource nativeSrc = nativeSourceFor(type);
        LotteryStakeSource effectiveSource = targetSource != null ? targetSource : nativeSrc;
        if (effectiveSource != nativeSrc) {
            if (type.isPenalty()) {
                throw new IllegalArgumentException("Для штрафов перенос в другую категорию недоступен");
            }
            if (type == LotteryRewardType.ADD_LAB && hasAvailableLabCapacity(student)) {
                throw new IllegalArgumentException("Сначала заполните доступные лабораторные работы до максимума");
            }
            if (type == LotteryRewardType.ADD_KT && hasAvailableKtCapacity(student)) {
                throw new IllegalArgumentException("Сначала заполните доступные контрольные точки до максимума");
            }
        }

        double remaining = (spin.getRemainingValue() != null && spin.getRemainingValue().doubleValue() > 0.005)
                ? spin.getRemainingValue().doubleValue()
                : spin.getRewardValue().doubleValue();
        Instant now = timeProvider.now();

        switch (effectiveSource) {
            case LAB -> {
                if (targetSlot == null) {
                    if (type == LotteryRewardType.SUB_LAB && autoApplied) {
                        spin.setStatus(LotterySpinStatus.APPLIED);
                        spin.setTargetSlot(null);
                        spin.setRemainingValue(BigDecimal.ZERO);
                        if (spin.getAppliedDelta() == null) {
                            spin.setAppliedDelta(BigDecimal.ZERO);
                        }
                        spin.setAutoApplied(true);
                        spin.setAppliedAt(now);
                        spinRepository.save(spin);
                        return;
                    }
                    throw new IllegalArgumentException("Выберите лабораторную работу (от 1 до 8)");
                }
                if (targetSlot < 1 || targetSlot > 8) {
                    throw new IllegalArgumentException("Некорректный номер лабораторной работы (допустимы 1–8)");
                }
                boolean isSub = type == LotteryRewardType.SUB_LAB;
                LabScoreService.LabSpec spec = LabScoreService.getLabSpec(targetSlot);
                StudentLab existing = studentLabRepository.findByStudentIdAndLabNumber(student.getId(), targetSlot)
                        .orElse(null);
                double prev = existing != null ? roundToTwoDecimals(existing.getScore()) : 0.0;

                if (!isSub && spec.maxTotal() - prev <= 0.005) {
                    throw new IllegalArgumentException("ЛР " + targetSlot + " уже на максимуме");
                }
                if (isSub && prev <= 0.005) {
                    throw new IllegalArgumentException("Нельзя списать баллы с лабораторной, у которой 0 баллов");
                }

                double desired = isSub
                        ? Math.max(0.0, prev - remaining)
                        : Math.min(spec.maxTotal(), prev + remaining);
                String reason = (isSub ? "Штраф в лотерее «Додеп»" : "Приз в лотерее «Додеп»")
                        + (autoApplied ? " (автовыбор)" : "");
                double newScore = applyLabMutation(student, targetSlot, desired, isSub, LabHistorySource.LOTTERY, reason);
                double stepDelta = roundToTwoDecimals(newScore - prev);
                recordStepAndUpdateSpin(
                        student, spin, LotteryStakeSource.LAB, targetSlot,
                        prev, newScore, stepDelta, remaining, false, autoApplied, now
                );
            }
            case KT -> {
                if (targetSlot == null) {
                    if (type == LotteryRewardType.SUB_KT && autoApplied) {
                        spin.setStatus(LotterySpinStatus.APPLIED);
                        spin.setTargetSlot(null);
                        spin.setRemainingValue(BigDecimal.ZERO);
                        if (spin.getAppliedDelta() == null) {
                            spin.setAppliedDelta(BigDecimal.ZERO);
                        }
                        spin.setAutoApplied(true);
                        spin.setAppliedAt(now);
                        spinRepository.save(spin);
                        return;
                    }
                    throw new IllegalArgumentException("Выберите контрольную точку (от 1 до 4)");
                }
                if (targetSlot < 1 || targetSlot > 4) {
                    throw new IllegalArgumentException("Некорректный номер контрольной точки (допустимы 1–4)");
                }
                boolean isSub = type == LotteryRewardType.SUB_KT;
                KtContext ktCtx = computeKtContext(student);
                double prev = ktCtx.slotScore(targetSlot);
                double maxKt = ktCtx.slotMax(targetSlot);

                if (!isSub) {
                    if (maxKt <= 0.0) {
                        throw new IllegalArgumentException("Нельзя начислить баллы на КТ " + targetSlot + ": контрольная точка ещё не настроена");
                    }
                    if (maxKt - prev <= 0.005) {
                        throw new IllegalArgumentException("КТ " + targetSlot + " уже на максимуме");
                    }
                } else if (prev <= 0.005) {
                    throw new IllegalArgumentException("Нельзя списать баллы с контрольной точки, у которой 0 баллов");
                }

                double desired = isSub
                        ? Math.max(0.0, prev - remaining)
                        : Math.min(maxKt, prev + remaining);
                double newScore = roundToTwoDecimals(desired);
                applyKtMutation(student, targetSlot, newScore);
                double stepDelta = roundToTwoDecimals(newScore - prev);
                recordStepAndUpdateSpin(
                        student, spin, LotteryStakeSource.KT, targetSlot,
                        prev, newScore, stepDelta, remaining, false, autoApplied, now
                );
            }
            case CTF -> {
                CtfContext ctx = computeCtfContext(student);
                int addPts = Math.max(1, (int) Math.round(remaining));
                scoreAdjustmentRepository.save(ScoreAdjustment.builder()
                        .studentId(student.getId())
                        .competitionId(ctx.activeCompId())
                        .points(addPts)
                        .reason("Выигрыш в лотерее «Додеп» (перенос остатка)")
                        .build());
                recordStepAndUpdateSpin(
                        student, spin, LotteryStakeSource.CTF, null,
                        ctx.ctfScore(), ctx.ctfScore() + addPts, addPts, remaining, true, autoApplied, now
                );
            }
        }
    }

    private void recordStepAndUpdateSpin(
            Student student,
            LotterySpin spin,
            LotteryStakeSource targetSource,
            Integer targetSlot,
            double prev,
            double newScore,
            double stepDelta,
            double remaining,
            boolean consumeAllRemaining,
            boolean autoApplied,
            Instant now
    ) {
        List<LotteryAllocation> allocations = spin.getAllocations() != null
                ? new ArrayList<>(spin.getAllocations())
                : new ArrayList<>();
        allocations.add(new LotteryAllocation(targetSource, targetSlot, stepDelta, prev, newScore));
        spin.setAllocations(allocations);

        double prevCumulative = spin.getAppliedDelta() != null ? spin.getAppliedDelta().doubleValue() : 0.0;
        spin.setAppliedDelta(BigDecimal.valueOf(roundToTwoDecimals(prevCumulative + stepDelta)));
        spin.setTargetSlot(targetSlot);
        spin.setPreviousValue(BigDecimal.valueOf(prev));
        spin.setNewValue(BigDecimal.valueOf(newScore));
        spin.setAutoApplied(autoApplied);

        double nextRemaining = consumeAllRemaining
                ? 0.0
                : roundToTwoDecimals(Math.max(0.0, remaining - Math.abs(stepDelta)));
        boolean hasMoreSlots = nextRemaining > 0.005 && hasEligibleSlots(student, spin.getRewardType());
        if (!hasMoreSlots) {
            spin.setRemainingValue(BigDecimal.ZERO);
            spin.setStatus(LotterySpinStatus.APPLIED);
            spin.setAppliedAt(now);
        } else {
            spin.setRemainingValue(BigDecimal.valueOf(nextRemaining));
            spin.setStatus(LotterySpinStatus.PENDING_TARGET);
        }
        spinRepository.save(spin);
    }

    private boolean hasEligibleSlots(Student student, LotteryRewardType type) {
        return switch (type) {
            case ADD_LAB, ADD_KT -> true;
            case SUB_LAB -> studentLabRepository.findAllByStudentId(student.getId())
                    .stream().anyMatch(l -> l != null && l.getScore() > 0.005);
            case SUB_KT -> {
                KtContext ktCtx = computeKtContext(student);
                for (int i = 1; i <= 4; i++) {
                    if (ktCtx.slotScore(i) > 0.005) yield true;
                }
                yield false;
            }
            default -> false;
        };
    }

    private boolean hasAvailableLabCapacity(Student student) {
        Map<Integer, Double> scores = studentLabRepository.findAllByStudentId(student.getId()).stream()
                .collect(Collectors.toMap(StudentLab::getLabNumber, StudentLab::getScore, (a, b) -> b));
        for (int i = 1; i <= 8; i++) {
            double max = LabScoreService.getLabSpec(i).maxTotal();
            if (max - scores.getOrDefault(i, 0.0) > 0.005) {
                return true;
            }
        }
        return false;
    }

    private boolean hasAvailableKtCapacity(Student student) {
        KtContext ktCtx = computeKtContext(student);
        for (int i = 1; i <= 4; i++) {
            double max = ktCtx.slotMax(i);
            if (max > 0.0 && max - ktCtx.slotScore(i) > 0.005) {
                return true;
            }
        }
        return false;
    }

    private double resolveMinBet(LotteryConfig config, LotteryStakeSource source) {
        return switch (source) {
            case CTF -> config.getMinBetCtf() != null && config.getMinBetCtf() > 0 ? config.getMinBetCtf() : 1.0;
            case LAB -> config.getMinBetLab() != null && config.getMinBetLab().doubleValue() > 0 ? config.getMinBetLab().doubleValue() : 1.0;
            case KT -> config.getMinBetKt() != null && config.getMinBetKt().doubleValue() > 0 ? config.getMinBetKt().doubleValue() : 1.0;
        };
    }

    private double computeStakeMultiplier(LotteryConfig config, LotteryStakeSource source, double stakeAmount) {
        double minBet = resolveMinBet(config, source);
        return roundToTwoDecimals(Math.max(1.0, stakeAmount / minBet));
    }

    private double computeEffectiveRewardValue(LotteryRewardType type, double baseValue, double multiplier) {
        if (type == LotteryRewardType.EXAM_GRADE) {
            return baseValue;
        }
        if (type.isCtf()) {
            return Math.max(1, (int) Math.round(baseValue * multiplier));
        }
        return roundToTwoDecimals(Math.max(0.01, baseValue * multiplier));
    }

    private String formatScaledRewardLabel(String baseLabel, LotteryRewardType type, double effectiveValue, double multiplier) {
        if (type == LotteryRewardType.EXAM_GRADE || multiplier <= 1.005) {
            return baseLabel;
        }
        String multStr = formatCompact(multiplier);
        String valStr = formatCompact(effectiveValue);
        String suffix = " (×" + multStr + " → " + valStr + ")";
        String combined = baseLabel + suffix;
        return combined.length() > 120 ? combined.substring(0, 120) : combined;
    }

    private static String formatCompact(double value) {
        double rounded = roundToTwoDecimals(value);
        if (Math.abs(rounded - Math.rint(rounded)) < 1e-9) {
            return String.valueOf((long) Math.rint(rounded));
        }
        return BigDecimal.valueOf(rounded).stripTrailingZeros().toPlainString();
    }

    private FallbackTarget selectFallbackTarget(Student student, LotteryRewardType type) {
        if (type == LotteryRewardType.SUB_LAB) {
            List<StudentLab> labs = studentLabRepository.findAllByStudentId(student.getId());
            Map<Integer, Double> scores = labs.stream()
                    .collect(Collectors.toMap(StudentLab::getLabNumber, StudentLab::getScore, (a, b) -> b));
            int bestSlot = -1;
            double bestScore = 0.0;
            for (int i = 1; i <= 8; i++) {
                double s = scores.getOrDefault(i, 0.0);
                if (s > bestScore + 1e-9) {
                    bestScore = s;
                    bestSlot = i;
                }
            }
            return bestSlot > 0 ? new FallbackTarget(LotteryStakeSource.LAB, bestSlot) : null;
        }
        if (type == LotteryRewardType.ADD_LAB) {
            Integer labSlot = findFirstNonFullLab(student);
            if (labSlot != null) {
                return new FallbackTarget(LotteryStakeSource.LAB, labSlot);
            }
            Integer ktSlot = findFirstNonFullKt(student);
            if (ktSlot != null) {
                return new FallbackTarget(LotteryStakeSource.KT, ktSlot);
            }
            return new FallbackTarget(LotteryStakeSource.CTF, null);
        }
        if (type == LotteryRewardType.SUB_KT) {
            KtContext ktCtx = computeKtContext(student);
            int bestSlot = -1;
            double bestScore = 0.0;
            for (int i = 1; i <= 4; i++) {
                double s = ktCtx.slotScore(i);
                if (s > bestScore + 1e-9) {
                    bestScore = s;
                    bestSlot = i;
                }
            }
            return bestSlot > 0 ? new FallbackTarget(LotteryStakeSource.KT, bestSlot) : null;
        }
        if (type == LotteryRewardType.ADD_KT) {
            Integer ktSlot = findFirstNonFullKt(student);
            if (ktSlot != null) {
                return new FallbackTarget(LotteryStakeSource.KT, ktSlot);
            }
            Integer labSlot = findFirstNonFullLab(student);
            if (labSlot != null) {
                return new FallbackTarget(LotteryStakeSource.LAB, labSlot);
            }
            return new FallbackTarget(LotteryStakeSource.CTF, null);
        }
        return null;
    }

    private Integer findFirstNonFullLab(Student student) {
        Map<Integer, Double> scores = studentLabRepository.findAllByStudentId(student.getId()).stream()
                .collect(Collectors.toMap(StudentLab::getLabNumber, StudentLab::getScore, (a, b) -> b));
        for (int i = 1; i <= 8; i++) {
            double max = LabScoreService.getLabSpec(i).maxTotal();
            if (max - scores.getOrDefault(i, 0.0) > 0.005) {
                return i;
            }
        }
        return null;
    }

    private Integer findFirstNonFullKt(Student student) {
        KtContext ktCtx = computeKtContext(student);
        for (int i = 1; i <= 4; i++) {
            double max = ktCtx.slotMax(i);
            if (max > 0.0 && max - ktCtx.slotScore(i) > 0.005) {
                return i;
            }
        }
        return null;
    }

    public double applyLabMutation(Student student, int labNum, double targetScore, boolean isPenaltyOrStake) {
        return applyLabMutation(student, labNum, targetScore, isPenaltyOrStake, false, LabHistorySource.LOTTERY, "Лотерея «Додеп»");
    }

    public double applyLabMutation(Student student, int labNum, double targetScore, boolean isPenaltyOrStake,
                                   LabHistorySource source, String reason) {
        return applyLabMutation(student, labNum, targetScore, isPenaltyOrStake, false, source, reason);
    }

    void awardFullLabCredit(Student student, int labNum) {
        awardFullLabCredit(student, labNum, LabHistorySource.LOTTERY, "Полный зачёт в лотерее «Додеп»");
    }

    public void awardFullLabCredit(Student student, int labNum, LabHistorySource source, String reason) {
        applyLabMutation(student, labNum, LabScoreService.getLabSpec(labNum).maxTotal(), false, true, source, reason);
    }

    public double applyLabMutation(Student student, int labNum, double targetScore, boolean isPenaltyOrStake,
                                   boolean fullCredit, LabHistorySource source, String reason) {
        LabScoreService.LabSpec spec = LabScoreService.getLabSpec(labNum);
        Optional<StudentLab> existingOpt = studentLabRepository.findByStudentIdAndLabNumber(student.getId(), labNum);
        StudentLab lab = existingOpt
                .orElseGet(() -> StudentLab.builder().student(student).labNumber(labNum).build());

        double oldScore = roundToTwoDecimals(lab.getScore());
        boolean oldAccepted = existingOpt.isPresent() && lab.isAccepted();
        double clampedScore = roundToTwoDecimals(Math.max(0.0, Math.min(targetScore, spec.maxTotal())));
        double actualDelta = roundToTwoDecimals(clampedScore - oldScore);

        lab.setMaxRawScore(spec.maxRawScore());
        lab.setMaxDefenseScore(spec.maxDefenseScore());

        double ratio = spec.maxTotal() > 0 ? (clampedScore / spec.maxTotal()) : 0.0;
        double recalculatedRaw = roundToTwoDecimals(spec.maxRawScore() * ratio);
        double recalculatedDefense = roundToTwoDecimals(
                Math.min(spec.maxDefenseScore(), Math.max(0.0, clampedScore - recalculatedRaw))
        );
        lab.setRawScore(recalculatedRaw);
        lab.setDefenseScore(recalculatedDefense);
        lab.setPenaltyCoefficient(1.0);
        lab.setScore(clampedScore);

        // Only an explicit full-credit award can grant acceptance. Ordinary points cannot.
        if (fullCredit) lab.setAccepted(true);
        if (isPenaltyOrStake && lab.isAccepted() && !LabScoreService.isSummaryScoreAccepted(clampedScore, spec)) {
            lab.setAccepted(false);
        }

        studentLabRepository.save(lab);

        labScoreService.recordLabHistory(
                student,
                labNum,
                source != null ? source : LabHistorySource.LOTTERY,
                oldScore,
                clampedScore,
                actualDelta,
                oldAccepted,
                lab.isAccepted(),
                reason,
                null,
                "Система"
        );

        Optional<LabScore> labScoreOpt = labScoreRepository.findByStudentId(student.getId());
        if (labScoreOpt.isPresent() && labScoreOpt.get().isManualScoreOverride()) {
            LabScore ls = labScoreOpt.get();
            int adjusted = Math.max(0, Math.min(143, (int) Math.round(ls.getScore() + actualDelta)));
            ls.setScore(adjusted);
            labScoreRepository.save(ls);
        } else {
            labScoreService.updateAggregatedLabScore(student);
        }

        return clampedScore;
    }

    public void applyKtMutation(Student student, int ktNum, double newScore) {
        double rounded = roundToTwoDecimals(Math.max(0.0, Math.min(newScore, KtScoreCalculator.MAX_MANUAL_KT_SCORE)));
        switch (ktNum) {
            case 1 -> {
                student.setKt1(rounded);
                student.setKt1ManualOverride(true);
            }
            case 2 -> {
                student.setKt2(rounded);
                student.setKt2ManualOverride(true);
            }
            case 3 -> {
                student.setKt3(rounded);
                student.setKt3ManualOverride(true);
            }
            case 4 -> {
                student.setKt4(rounded);
                student.setKt4ManualOverride(true);
            }
            default -> throw new IllegalArgumentException("Некорректный номер контрольной точки (допустимы 1–4)");
        }
        studentRepository.save(student);
    }

    private int rollRewardIndex(List<LotteryReward> activeRewards) {
        double totalWeight = activeRewards.stream()
                .mapToDouble(r -> r.getWeight().doubleValue())
                .sum();
        if (totalWeight <= 0.0) {
            return 0;
        }
        double roll = random.nextDouble() * totalWeight;
        double cumulative = 0.0;
        for (int i = 0; i < activeRewards.size(); i++) {
            cumulative += activeRewards.get(i).getWeight().doubleValue();
            if (roll < cumulative) {
                return i;
            }
        }
        return activeRewards.size() - 1;
    }

    private StudentLotteryStateDto buildStudentState(Student student, Instant now) {
        LotteryConfig config = getOrCreateDefaultConfig(false);
        List<LotteryReward> activeRewards = rewardRepository.findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc();
        StudentLotteryBalancesDto balances = buildBalances(student);

        Optional<LotterySpin> pendingOpt = spinRepository.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET);
        LotterySpinDto pendingDto = pendingOpt.map(s -> toSpinDtos(List.of(s)).get(0)).orElse(null);

        List<LotterySpin> history = spinRepository.findAllByStudentIdOrderByCreatedAtDesc(
                student.getId(), PageRequest.of(0, STUDENT_HISTORY_LIMIT));

        return new StudentLotteryStateDto(
                toConfigDto(config),
                toRewardDtos(activeRewards),
                balances,
                pendingDto,
                toSpinDtos(history),
                now,
                blackjackRounds.existsByStudentIdAndFinishedAtIsNull(student.getId())
        );
    }

    StudentLotteryBalancesDto buildBalances(Student student) {
        return buildBalances(student, computeCtfContext(student));
    }

    public StudentLotteryBalancesDto buildBalances(Student student, CtfContext ctfCtx) {
        List<StudentLab> studentLabs = studentLabRepository.findAllByStudentId(student.getId());
        Map<Integer, StudentLab> labByNum = studentLabs.stream()
                .collect(Collectors.toMap(StudentLab::getLabNumber, l -> l, (a, b) -> b));

        List<StudentLotteryBalancesDto.LabBalanceDto> labs = new ArrayList<>(8);
        for (int i = 1; i <= 8; i++) {
            LabScoreService.LabSpec spec = LabScoreService.getLabSpec(i);
            StudentLab sl = labByNum.get(i);
            double current = sl != null ? roundToTwoDecimals(sl.getScore()) : 0.0;
            boolean accepted = sl != null && sl.isAccepted();
            labs.add(new StudentLotteryBalancesDto.LabBalanceDto(
                    i, "ЛР " + i, current, spec.maxTotal(), accepted));
        }

        KtContext ktCtx = computeKtContext(student);
        List<StudentLotteryBalancesDto.KtBalanceDto> kts = new ArrayList<>(4);
        for (int i = 1; i <= 4; i++) {
            double max = ktCtx.slotMax(i);
            kts.add(new StudentLotteryBalancesDto.KtBalanceDto(
                    i, "КТ " + i, ktCtx.slotScore(i), max, max > 0.0));
        }

        return new StudentLotteryBalancesDto(ctfCtx.ctfScore(), labs, kts, student.getExamScore());
    }

    public record CtfContext(int ctfScore, UUID activeCompId) {
    }

    public CtfContext computeCtfContext(Student student) {
        List<Attempt> attempts = attemptRepository.findAllByStudentId(student.getId());
        List<QuizAttempt> quizzes = quizAttemptRepository.findAllByStudentId(student.getId());
        Map<UUID, Test> testMap = loadCompleteTestMap(quizzes);
        List<Test> allTests = new ArrayList<>(testMap.values());
        List<PromoCodeClaim> claims = promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId());
        List<ScoreAdjustment> adjustments = scoreAdjustmentRepository.findAllByStudentId(student.getId());

        List<Competition> competitions = competitionRepository != null
                ? competitionRepository.findAll()
                : Collections.emptyList();
        Competition activeComp = StudentScoreCalculator.selectActiveCompetition(competitions, timeProvider.now());
        List<Object[]> competitionTaskPoolRows = competitionRepository != null
                ? competitionRepository.findAllCompetitionTaskPools()
                : Collections.emptyList();
        List<Object[]> testTaskIdRows = testRepository != null
                ? testRepository.findAllTestTaskIds()
                : Collections.emptyList();
        StudentScoreCalculator.CompetitionTaskScope taskScope =
                StudentScoreCalculator.buildTaskScope(activeComp, competitions, allTests, competitionTaskPoolRows, testTaskIdRows);

        AcademicGroup studentGroup = null;
        if (student.getGroupId() != null && academicGroupRepository != null) {
            studentGroup = academicGroupRepository.findById(student.getGroupId()).orElse(null);
        }
        if (studentGroup == null
                && student.getAcademicGroup() != null
                && org.hibernate.Hibernate.isInitialized(student.getAcademicGroup())) {
            studentGroup = student.getAcademicGroup();
        }
        double ctfNorm = AcademicGroup.resolveCtfNorm(studentGroup);

        StudentScoreCalculator.CtfScoreResult result = StudentScoreCalculator.calculateCtfScore(
                student, attempts, quizzes, testMap, activeComp, taskScope, claims, adjustments, ctfNorm);
        return new CtfContext(result.ctfScore(), activeComp != null ? activeComp.getId() : null);
    }

    private record KtContext(KtScoreCalculator.StudentKtResult result, KtScoreCalculator.KtMaxProfile maxProfile) {
        double slotScore(int slot) {
            return switch (slot) {
                case 1 -> result.kt1();
                case 2 -> result.kt2();
                case 3 -> result.kt3();
                case 4 -> result.kt4();
                default -> 0.0;
            };
        }

        double slotMax(int slot) {
            return switch (slot) {
                case 1 -> maxProfile.kt1Max();
                case 2 -> maxProfile.kt2Max();
                case 3 -> maxProfile.kt3Max();
                case 4 -> maxProfile.kt4Max();
                default -> 0.0;
            };
        }
    }

    private KtContext computeKtContext(Student student) {
        List<QuizAttempt> quizzes = quizAttemptRepository.findAllByStudentId(student.getId());
        Map<UUID, Test> testMap = loadCompleteTestMap(quizzes);
        List<Test> allTests = new ArrayList<>(testMap.values());

        List<UUID> ktTestIds = allTests.stream()
                .filter(t -> t != null && t.getId() != null && t.isControlPoint())
                .map(Test::getId)
                .toList();
        List<QuizQuestion> ktQuestions = Collections.emptyList();
        if (quizQuestionRepository != null && !ktTestIds.isEmpty()) {
            List<QuizQuestion> byIds = quizQuestionRepository.findAllByTestIdIn(ktTestIds);
            if (byIds != null && !byIds.isEmpty()) {
                ktQuestions = byIds;
            } else {
                List<QuizQuestion> fallbackAll = quizQuestionRepository.findAll();
                if (fallbackAll != null) {
                    ktQuestions = fallbackAll;
                }
            }
        }
        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(ktQuestions);

        UUID studentFlowId = null;
        if (student.getGroupId() != null) {
            Optional<AcademicGroup> groupOpt = academicGroupRepository.findById(student.getGroupId());
            if (groupOpt.isPresent()) {
                studentFlowId = groupOpt.get().getStreamId();
            }
        }

        List<Student> peerStudents = new ArrayList<>();
        if (studentFlowId != null) {
            List<Student> flowPeers = studentRepository.findByAcademicFlowId(studentFlowId);
            if (flowPeers != null) {
                peerStudents.addAll(flowPeers);
            }
        } else if (student.getGroupId() != null) {
            List<Student> groupPeers = studentRepository.findByAcademicGroupId(student.getGroupId());
            if (groupPeers != null) {
                peerStudents.addAll(groupPeers);
            }
        }
        if (peerStudents.stream().noneMatch(s -> s != null && Objects.equals(s.getId(), student.getId()))) {
            peerStudents.add(student);
        }

        List<QuizAttempt> ktAttempts = new ArrayList<>();
        if (quizzes != null) {
            ktAttempts.addAll(quizzes);
        }
        if (!ktTestIds.isEmpty()) {
            List<QuizAttempt> allControlPointAttempts =
                    quizAttemptRepository.findAllByTestType(TestType.CONTROL_POINT);
            if (allControlPointAttempts != null) {
                ktAttempts.addAll(allControlPointAttempts);
            }
        }

        KtScoreCalculator.KtMaxProfile maxProfile = KtScoreCalculator.computeMaxProfile(
                peerStudents, allTests, ktAttempts, questionPointsByTestId);
        KtScoreCalculator.StudentKtResult result = KtScoreCalculator.computeStudentKt(
                student, quizzes, testMap, maxProfile);
        return new KtContext(result, maxProfile);
    }

    private Map<UUID, Test> loadCompleteTestMap(List<QuizAttempt> studentQuizzes) {
        Map<UUID, Test> testMap = new HashMap<>();
        List<Test> allTests = testRepository.findAll();
        if (allTests != null) {
            for (Test t : allTests) {
                if (t != null && t.getId() != null) {
                    testMap.put(t.getId(), t);
                }
            }
        }
        if (studentQuizzes != null && !studentQuizzes.isEmpty()) {
            Set<UUID> missingIds = studentQuizzes.stream()
                    .filter(Objects::nonNull)
                    .map(QuizAttempt::getQuizId)
                    .filter(id -> id != null && !testMap.containsKey(id))
                    .collect(Collectors.toSet());
            if (!missingIds.isEmpty()) {
                for (Test t : testRepository.findAllById(missingIds)) {
                    if (t != null && t.getId() != null) {
                        testMap.putIfAbsent(t.getId(), t);
                    }
                }
            }
        }
        return testMap;
    }

    public Student resolveEligibleStudent(Authentication auth) {
        User user = resolveUser(auth);
        Student student = studentRepository.findByUserId(user.getId())
                .orElseThrow(() -> new IllegalStateException("Профиль студента не привязан к учётной записи"));
        validateStudentStatus(student);
        return student;
    }

    public Student resolveEligibleStudentWithLock(Authentication auth) {
        User user = resolveUser(auth);
        Student student = studentRepository.findByUserIdWithLock(user.getId())
                .orElseThrow(() -> new IllegalStateException("Профиль студента не привязан к учётной записи"));
        validateStudentStatus(student);
        return student;
    }

    private User resolveUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            throw new IllegalStateException("Требуется авторизация");
        }
        if (auth.getPrincipal() instanceof User u && u.getId() != null) {
            return u;
        }
        String name = auth.getName();
        if (name == null || name.isBlank()) {
            throw new IllegalStateException("Требуется авторизация");
        }
        String normalized = name.trim();
        Optional<User> userOpt = normalized.contains("@")
                ? userRepository.findByEmail(normalized).or(() -> userRepository.findByUsername(normalized))
                : userRepository.findByUsername(normalized).or(() -> userRepository.findByEmail(normalized));
        return userOpt.orElseThrow(() -> new IllegalStateException("Пользователь не найден"));
    }

    private void validateStudentStatus(Student student) {
        if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
            throw new IllegalStateException("Лотерея недоступна до подтверждения привязки профиля студента");
        }
        if (student.getStatus() == StudentStatus.BLOCKED) {
            throw new IllegalStateException("Учётная запись студента заблокирована");
        }
        if (student.getStatus() == StudentStatus.DISQUALIFIED) {
            throw new IllegalStateException("Лотерея недоступна для дисквалифицированного студента");
        }
    }

    private LotteryConfig getOrCreateDefaultConfig(boolean persistIfMissing) {
        Optional<LotteryConfig> existing = configRepository.findById(CONFIG_ID);
        if (existing.isPresent()) {
            return existing.get();
        }
        LotteryConfig created = LotteryConfig.builder()
                .id(CONFIG_ID)
                .enabled(false)
                .title("Додеп")
                .description("Испытайте удачу: поставьте баллы CTF, лабораторных или КТ и крутите колесо.")
                .acceptCtf(true)
                .minBetCtf(10)
                .acceptLab(true)
                .minBetLab(BigDecimal.valueOf(2.00))
                .acceptKt(true)
                .minBetKt(BigDecimal.valueOf(2.00))
                .updatedAt(timeProvider.now())
                .build();
        return persistIfMissing ? configRepository.save(created) : created;
    }

    private LotteryConfigDto toConfigDto(LotteryConfig c) {
        return new LotteryConfigDto(
                c.isEnabled(),
                c.getTitle(),
                c.getDescription(),
                c.isAcceptCtf(),
                c.getMinBetCtf() != null ? c.getMinBetCtf() : 10,
                c.isAcceptLab(),
                c.getMinBetLab() != null ? roundToTwoDecimals(c.getMinBetLab().doubleValue()) : 2.0,
                c.isAcceptKt(),
                c.getMinBetKt() != null ? roundToTwoDecimals(c.getMinBetKt().doubleValue()) : 2.0,
                c.getUpdatedAt()
        );
    }

    private List<LotteryRewardDto> toRewardDtos(List<LotteryReward> rewards) {
        if (rewards == null || rewards.isEmpty()) {
            return List.of();
        }
        double totalWeight = rewards.stream()
                .mapToDouble(r -> r.getWeight() != null ? r.getWeight().doubleValue() : 0.0)
                .sum();
        return rewards.stream()
                .map(r -> {
                    double w = r.getWeight() != null ? r.getWeight().doubleValue() : 0.0;
                    double prob = totalWeight > 0.0 ? roundToTwoDecimals((w / totalWeight) * 100.0) : 0.0;
                    return new LotteryRewardDto(
                            r.getId(),
                            r.getLabel(),
                            r.getRewardType(),
                            r.getRewardValue() != null ? roundToTwoDecimals(r.getRewardValue().doubleValue()) : 0.0,
                            roundToTwoDecimals(w),
                            prob,
                            r.getColor(),
                            r.getSortOrder() != null ? r.getSortOrder() : 0,
                            r.isActive()
                    );
                })
                .toList();
    }

    private List<LotterySpinDto> toSpinDtos(List<LotterySpin> spins) {
        if (spins == null || spins.isEmpty()) {
            return List.of();
        }
        Set<UUID> studentIds = spins.stream()
                .map(LotterySpin::getStudentId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Student> studentMap = studentIds.isEmpty()
                ? Collections.emptyMap()
                : studentRepository.findAllById(studentIds).stream()
                        .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));
        Map<UUID, String> groupNames = new HashMap<>();
        Set<UUID> groupIds = studentMap.values().stream()
                .map(Student::getGroupId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (!groupIds.isEmpty()) {
            academicGroupRepository.findAllById(groupIds)
                    .forEach(g -> groupNames.put(g.getId(), g.getName()));
        }

        return spins.stream().map(s -> {
            Student st = studentMap.get(s.getStudentId());
            String fullName = st != null ? st.getFullName() : "Студент";
            String groupName = st != null && st.getGroupId() != null
                    ? groupNames.getOrDefault(st.getGroupId(), "Без группы")
                    : "Без группы";
            return new LotterySpinDto(
                    s.getId(),
                    s.getStudentId(),
                    fullName,
                    groupName,
                    s.getStakeSource(),
                    s.getStakeSlot(),
                    s.getStakeAmount() != null ? roundToTwoDecimals(s.getStakeAmount().doubleValue()) : 0.0,
                    s.getStakeMultiplier() != null ? roundToTwoDecimals(s.getStakeMultiplier().doubleValue()) : 1.0,
                    s.getRewardId(),
                    s.getRewardLabel(),
                    s.getRewardType(),
                    s.getRewardValue() != null ? roundToTwoDecimals(s.getRewardValue().doubleValue()) : 0.0,
                    s.getRewardColor(),
                    s.getStatus(),
                    s.getTargetSlot(),
                    s.getAppliedDelta() != null ? roundToTwoDecimals(s.getAppliedDelta().doubleValue()) : null,
                    s.getPreviousValue() != null ? roundToTwoDecimals(s.getPreviousValue().doubleValue()) : null,
                    s.getNewValue() != null ? roundToTwoDecimals(s.getNewValue().doubleValue()) : null,
                    s.getRemainingValue() != null ? roundToTwoDecimals(s.getRemainingValue().doubleValue()) : 0.0,
                    s.getAllocations() != null ? s.getAllocations() : List.of(),
                    s.getTargetDeadlineAt(),
                    s.isAutoApplied(),
                    s.getCreatedAt(),
                    s.getAppliedAt()
            );
        }).toList();
    }

    void logAdminAudit(User actor, String action, String target, String details) {
        if (auditService == null) {
            return;
        }
        UUID actorId = actor != null ? actor.getId() : null;
        String username = actor != null && actor.getUsername() != null ? actor.getUsername() : "ADMIN";
        String role = actor != null && actor.getRole() != null ? actor.getRole().name() : "ADMIN";
        auditService.logEvent(actorId, username, role, action, target, null, details, null);
    }

    void logStudentAudit(Student student, String action, String target, String details) {
        if (auditService == null) {
            return;
        }
        auditService.logEvent(student.getUserId(), student.getStudentCode(), "PARTICIPANT", action, target, null, details, null);
    }

    public void broadcastLeaderboardUpdate() {
        if (leaderboardService != null) {
            try {
                leaderboardService.broadcastUpdate();
            } catch (Exception e) {
                log.warn("Failed to broadcast leaderboard update after lottery action: {}", e.getMessage());
            }
        }
    }

    private static double roundToTwoDecimals(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
