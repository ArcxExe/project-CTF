package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.CrashDto.*;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.entity.CrashRound.Outcome;
import com.arcx.ctfplatform.lottery.repository.*;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;

@Service
@RequiredArgsConstructor
@Transactional
public class CrashService {
    private final SecureRandom random = new SecureRandom();
    private final LotteryService lottery;
    private final CrashRoundRepository rounds;
    private final CrashConfigRepository configs;
    private final BlackjackRoundRepository blackjack;
    private final LotterySpinRepository spins;
    private final StudentRepository students;
    private final ScoreAdjustmentRepository adjustments;
    private final TimeProvider clock;
    private final CrashCashoutRequests cashouts;

    private Settings settings() {
        var config = configs.findById((short) 1).orElseThrow();
        return new Settings(config.getVersion(), config.getRules());
    }

    private static boolean valid(LotteryStakeSource source, BigDecimal amount) {
        return amount != null && amount.signum() > 0 && amount.scale() >= -6
                && amount.stripTrailingZeros().scale() <= (source == CTF ? 0 : 2);
    }

    public Settings configure(User actor, Settings request) {
        var config = configs.findById((short) 1).orElseThrow();
        if (config.getVersion() != request.version()) throw new IllegalStateException("Настройки изменились. Обновите страницу");
        var rules = request.rules();
        if (rules.minCashout().compareTo(rules.cap()) > 0)
            throw new IllegalArgumentException("Минимум вывода не может превышать предел полёта");
        boolean any = false;
        for (var source : LotteryStakeSource.values()) {
            var limit = rules.limits().get(source);
            int max = switch (source) { case CTF -> 100000; case LAB -> 143; case KT -> 100; };
            if (limit == null || !valid(source, limit.min()) || !valid(source, limit.max())
                    || limit.min().compareTo(limit.max()) > 0 || limit.max().compareTo(BigDecimal.valueOf(max)) > 0)
                throw new IllegalArgumentException("Проверьте лимиты ставок для " + source);
            any |= limit.enabled();
        }
        if (rules.enabled() && !any) throw new IllegalArgumentException("Выберите источник баллов");
        config.setRules(rules);
        configs.saveAndFlush(config);
        lottery.logAdminAudit(actor, "CRASH_CONFIG", "CRASH:1", rules.toString());
        return settings();
    }

    @Transactional(readOnly = true)
    public AdminState admin(AdminHistory.Filter filter, Outcome outcome, Order order) {
        var spec = HistorySearch.<CrashRound>matching(filter).and((root, query, cb) ->
                outcome == null ? cb.isNotNull(root.get("finishedAt")) : cb.equal(root.get("outcome"), outcome));
        var page = HistorySearch.page(filter);
        if (order != null) {
            String field = switch (order) {
                case STAKE_ASC, STAKE_DESC -> "stake";
                case MULTIPLIER_ASC, MULTIPLIER_DESC -> "multiplier";
                case DELTA_ASC, DELTA_DESC -> "delta";
            };
            var direction = order.name().endsWith("_ASC") ? Sort.Direction.ASC : Sort.Direction.DESC;
            page = page.withSort(Sort.by(direction, field).and(page.getSort()));
        }
        var history = rounds.findAll(spec, page);
        return new AdminState(settings(), history.stream().map(r -> result(r, true)).toList(),
                new AdminHistory(history.getTotalElements(), history.getSize(), rounds.historyPlayers()));
    }

    private String blocked(Student student) {
        if (blackjack.existsByStudentIdAndFinishedAtIsNull(student.getId())) return "Завершите раздачу в блэкджеке";
        if (blackjack.existsByStudentIdAndRemainingGreaterThan(student.getId(), BigDecimal.ZERO))
            return "Распределите выигрыш в блэкджеке";
        if (spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(student.getId(), LotterySpinStatus.PENDING_TARGET)
                .isPresent()) return "Примените результат колеса";
        if (lottery.hasPendingDrop(student.getId())) return LotteryService.PENDING_DROP_MESSAGE;
        return null;
    }

    private Quota quota(Student student, Settings settings) {
        Integer limit = settings.rules().dailyLimit();
        if (limit == null || limit == 0) return null;
        var day = Duration.ofHours(24);
        var times = rounds.recentLaunches(student.getId(), clock.now().minus(day),
                org.springframework.data.domain.PageRequest.of(0, limit));
        return new Quota(times.size(), times.size() < limit ? null : times.getLast().plus(day));
    }

    public State launch(Authentication auth, Launch request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var config = settings();
        var rules = config.rules();
        if (!rules.enabled()) throw new IllegalStateException("Полёты отключены преподавателем");
        if (!config.version().equals(request.revision())) throw new IllegalStateException("Условия изменились. Ставка не принята, баллы не списаны.");
        var history = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        var last = history.isEmpty() ? null : history.getFirst();
        if (!Objects.equals(request.previousRoundId(), last == null ? null : last.getId())
                || last != null && (last.getFinishedAt() == null || last.getRemaining().signum() > 0))
            throw new IllegalStateException("Завершите предыдущий полёт и распределите выигрыш");
        String reason = blocked(student);
        if (reason != null) throw new IllegalStateException(reason);
        var limit = rules.limits().get(request.source());
        if (!limit.enabled() || !valid(request.source(), request.stake()) || request.stake().compareTo(limit.min()) < 0
                || request.stake().compareTo(limit.max()) > 0) throw new IllegalArgumentException("Недопустимая ставка");
        if (request.autoAt() != null && (request.autoAt().compareTo(rules.cap()) > 0
                || request.autoAt().compareTo(rules.minCashout()) < 0))
            throw new IllegalArgumentException("Автовывод за пределами разрешённых множителей");
        var quota = quota(student, config);
        if (quota != null && quota.availableAt() != null)
            throw new IllegalStateException("Исчерпан лимит полётов за 24 часа");
        var context = lottery.computeCtfContext(student);
        var balances = lottery.buildBalances(student, context);
        var balance = RoundScores.balance(request.source(), request.slot(), balances);
        if (request.stake().compareTo(balance.current()) > 0 || balance.current().compareTo(balance.max()) > 0)
            throw new IllegalArgumentException("Недостаточно баллов или источник недоступен");
        var r = new CrashRound();
        if (last != null) r.setCtfCarry(last.getCtfCarry());
        r.setStudentId(student.getId());
        r.setStakeSource(request.source());
        r.setStakeSlot(request.slot());
        r.setStake(request.stake());
        if (request.source() == CTF) r.setCompetitionId(context.activeCompId());
        r.setRules(rules);
        r.setAutoAt(request.autoAt());
        r.setCrashAt(CrashEngine.sample(rules, random));
        r.setCreatedAt(Instant.ofEpochMilli(clock.now().toEpochMilli()));
        r.setDeadline(CrashEngine.deadline(r));
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "CRASH_START", "CRASH:" + r.getId(), request.toString());
        var checkedAt = clock.now();
        if (!r.getDeadline().isAfter(checkedAt)) {
            finish(student, r, checkedAt);
            return snapshot(student);
        }
        return new State(config, balances, null, flight(r), history.stream().limit(29).map(row -> result(row, false)).toList(),
                null, checkedAt.toEpochMilli(), null);
    }

    public State cashout(Authentication auth, Cashout request) {
        var now = clock.now();
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var r = rounds.findByStudentIdAndFinishedAtIsNull(student.getId()).orElse(null);
        if (r != null && r.getId().equals(request.id()))
            finish(student, r, cashouts.checkedAt(student.getUserId(), r.getId(), now));
        return snapshot(student);
    }

    private void finish(Student student, CrashRound r, Instant now) {
        // Fetch balances before changing the managed row. A query may flush it before delta is set.
        var balance = RoundScores.balance(r, lottery.buildBalances(student));
        CrashEngine.finish(r, now);
        var net = r.getOutcome() == Outcome.CRASH ? r.getStake().negate()
                : r.getStake().multiply(r.getMultiplier().subtract(BigDecimal.ONE))
                    .setScale(r.getStakeSource() == CTF ? 0 : 2, RoundingMode.DOWN);
        RoundScores.settle(lottery, adjustments, student, r, balance, net, "Ракета");
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "CRASH_" + r.getOutcome(), "CRASH:" + r.getId(),
                "multiplier=" + r.getMultiplier() + ", delta=" + r.getDelta() + ", remaining=" + r.getRemaining());
    }

    public State transfer(Authentication auth, Transfer request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var r = rounds.findById(request.id()).filter(row -> row.getStudentId().equals(student.getId())
                && row.getRemaining().signum() > 0).orElseThrow(() -> new IllegalStateException("Остаток уже распределён"));
        var target = RoundScores.transfer(lottery, adjustments, student, r, request, "Ракета");
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "CRASH_TRANSFER", "CRASH:" + r.getId(), target.toString());
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student);
    }

    public void expire(UUID studentId) {
        students.findByIdWithLock(studentId).ifPresent(this::expireLocked);
    }

    private void expireLocked(Student student) {
        rounds.findByStudentIdAndFinishedAtIsNull(student.getId()).ifPresent(r -> checkFlight(student, r));
    }

    private Instant checkFlight(Student student, CrashRound r) {
        var checkedAt = cashouts.checkedAt(student.getUserId(), r.getId(), clock.now());
        if (!r.getDeadline().isAfter(checkedAt)) finish(student, r, checkedAt);
        return checkedAt;
    }

    @Transactional(readOnly = true)
    public Pulse pulse(User user, UUID id) {
        var now = cashouts.checkedAt(user.getId(), id, clock.now());
        return new Pulse(now.toEpochMilli(), !rounds.flying(id, user.getId(), now));
    }

    public State state(Authentication auth) {
        return snapshot(lottery.resolveEligibleStudentWithLock(auth));
    }

    private Flight flight(CrashRound r) {
        return new Flight(r.getId(), r.getStakeSource(), r.getStakeSlot(), r.getStake(),
                r.getAutoAt(), r.getCreatedAt(), r.getRules().seconds(), r.getRules().cap());
    }

    private Result result(CrashRound r, boolean admin) {
        return new Result(r.getStudentId(), flight(r), r.getOutcome(), r.getMultiplier(),
                r.getDelta(), r.getRemaining(), r.getTransfers(), r.getCtfCarry(), admin ? r.getCrashAt() : null);
    }

    private State snapshot(Student student) {
        var rows = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        var last = rows.isEmpty() ? null : rows.getFirst();
        // Report the instant we checked the flight, even if loading balances takes it past the deadline.
        var checkedAt = last != null && last.getFinishedAt() == null ? checkFlight(student, last) : clock.now();
        var balances = lottery.buildBalances(student);
        var active = last != null && last.getFinishedAt() == null ? flight(last) : null;
        var overflow = last != null && last.getRemaining().signum() > 0 ? RoundScores.overflow(last, balances) : null;
        var history = rows.stream().filter(r -> r.getFinishedAt() != null).map(r -> result(r, false)).toList();
        var config = settings();
        if (active != null) config = new Settings(config.version(), last.getRules());
        var quota = active == null ? quota(student, config) : null;
        return new State(config, balances, active == null ? blocked(student) : null, active,
                history, overflow, checkedAt.toEpochMilli(), quota);
    }
}
