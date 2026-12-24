package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.SlotDto.*;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.repository.*;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;

@Service
@RequiredArgsConstructor
@Transactional
public class SlotService {
    private final SecureRandom random = new SecureRandom();
    private final LotteryService lottery;
    private final SlotRoundRepository rounds;
    private final SlotConfigRepository configs;
    private final BlackjackRoundRepository blackjack;
    private final CrashRoundRepository flights;
    private final LotterySpinRepository wheel;
    private final ScoreAdjustmentRepository adjustments;
    private final TimeProvider clock;

    private SlotConfig config() { return configs.findById((short) 1).orElseThrow(); }

    private static boolean valid(LotteryStakeSource source, BigDecimal amount) {
        return amount != null && amount.signum() > 0 && amount.scale() >= -6
                && amount.stripTrailingZeros().scale() <= (source == CTF ? 0 : 2);
    }

    public Settings configure(User actor, Settings request) {
        var config = config();
        if (config.getVersion() != request.version()) throw new IllegalStateException("Настройки изменились. Обновите страницу");
        var rules = request.rules();
        if (!rules.symbols().keySet().equals(SlotEngine.DEFAULTS.payouts().keySet()))
            throw new IllegalArgumentException("Укажите вес каждого символа");
        if (!rules.bonusRates().keySet().equals(SlotEngine.DEFAULTS.bonuses().keySet())
                || rules.bonusRates().values().stream().mapToInt(Integer::intValue).sum() > 10000)
            throw new IllegalArgumentException("Укажите доли всех бонусов. Сумма не должна превышать 100%");
        SlotEngine.validate(rules);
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
        lottery.logAdminAudit(actor, "SLOTS_CONFIG", "SLOTS:1", rules.toString());
        return new Settings(config.getVersion(), config.getRules());
    }

    @Transactional(readOnly = true)
    public AdminState admin(User actor, AdminHistory.Filter filter, Outcome outcome, Order order) {
        var cutoff = rounds.historyCutoff(actor.getId(), true).orElse(Instant.EPOCH);
        var spec = HistorySearch.<SlotRound>matching(filter).and((root, query, cb) ->
                cb.greaterThan(root.get("createdAt"), cutoff));
        if (outcome != null) spec = spec.and((root, query, cb) -> outcome == Outcome.LOSS
                ? cb.lt(root.get("delta"), 0) : cb.ge(root.get("delta"), 0));
        var page = HistorySearch.page(filter);
        if (order != null) {
            var direction = order.name().endsWith("_ASC") ? Sort.Direction.ASC : Sort.Direction.DESC;
            var field = order.name().startsWith("STAKE") ? "stake" : "delta";
            page = page.withSort(Sort.by(direction, field).and(page.getSort()));
        }
        var history = rounds.findAll(spec, page);
        var config = config();
        return new AdminState(new Settings(config.getVersion(), config.getRules()), SlotEngine.DEFAULT_RULES,
                history.stream().map(SlotService::result).toList(),
                new AdminHistory(history.getTotalElements(), history.getSize(), rounds.historyPlayers(cutoff)));
    }

    public AdminState clearAdminHistory(User actor) {
        rounds.clearHistory(actor.getId(), true, clock.now().truncatedTo(ChronoUnit.MICROS));
        lottery.logAdminAudit(actor, "SLOTS_CLEAR_HISTORY", "USER:" + actor.getId(), "view=admin");
        return admin(actor, AdminHistory.Filter.ALL, null, null);
    }

    public State clearHistory(Authentication auth) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        rounds.clearHistory(student.getUserId(), false, clock.now().truncatedTo(ChronoUnit.MICROS));
        lottery.logStudentAudit(student, "SLOTS_CLEAR_HISTORY", "STUDENT:" + student.getId(), "view=student");
        return snapshot(student);
    }

    private String blocked(Student student) {
        var id = student.getId();
        if (flights.existsByStudentIdAndFinishedAtIsNull(id)) return "Завершите полёт в «Ракете»";
        if (blackjack.existsByStudentIdAndFinishedAtIsNull(id)) return "Завершите раздачу в блэкджеке";
        if (blackjack.existsByStudentIdAndRemainingGreaterThan(id, BigDecimal.ZERO)) return "Распределите выигрыш в блэкджеке";
        if (wheel.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(id, LotterySpinStatus.PENDING_TARGET).isPresent())
            return "Примените результат колеса";
        if (lottery.hasPendingDrop(id)) return LotteryService.PENDING_DROP_MESSAGE;
        return null;
    }

    public State spin(Authentication auth, Spin request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var config = config();
        var rules = config.getRules();
        if (!rules.enabled()) throw new IllegalStateException("Слоты отключены преподавателем");
        if (config.getVersion() != request.revision()) throw new IllegalStateException("Условия изменились. Ставка не принята");
        var history = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        var last = history.isEmpty() ? null : history.getFirst();
        if (!Objects.equals(request.previousRoundId(), last == null ? null : last.getId()))
            throw new IllegalStateException("Результат изменился. Ставка не принята");
        if (last != null && last.getRemaining().signum() > 0) throw new IllegalStateException("Распределите выигрыш");
        String reason = blocked(student);
        if (reason != null) throw new IllegalStateException(reason);
        var limit = rules.limits().get(request.source());
        if (!limit.enabled() || !valid(request.source(), request.stake()) || request.stake().compareTo(limit.min()) < 0
                || request.stake().compareTo(limit.max()) > 0) throw new IllegalArgumentException("Недопустимая ставка");
        var context = lottery.computeCtfContext(student);
        var balance = RoundScores.balance(request.source(), request.slot(), lottery.buildBalances(student, context));
        if (request.stake().compareTo(balance.current()) > 0 || balance.current().compareTo(balance.max()) > 0)
            throw new IllegalArgumentException("Недостаточно баллов или источник недоступен");
        if (request.source() == CTF) {
            long maxGain = (SlotEngine.maxMultiplier(rules) - 1L) * request.stake().longValueExact();
            if (context.ctfScore() + maxGain > Integer.MAX_VALUE)
                throw new IllegalStateException("Возможный выигрыш превысит предел баланса CTF. Уменьшите ставку или смените источник.");
        }

        var r = new SlotRound();
        r.setStudentId(student.getId());
        r.setStakeSource(request.source());
        r.setStakeSlot(request.slot());
        r.setStake(request.stake());
        if (request.source() == CTF) r.setCompetitionId(context.activeCompId());
        var now = clock.now().truncatedTo(ChronoUnit.MICROS);
        if (last != null) {
            r.setCtfCarry(last.getCtfCarry());
            if (!now.isAfter(last.getCreatedAt())) now = last.getCreatedAt().plus(1, ChronoUnit.MICROS);
        }
        r.setCreatedAt(now);
        r.setDeadline(now);
        r.setFinishedAt(now);
        r.setDraw(SlotEngine.spin(rules, random));
        var net = request.stake().multiply(BigDecimal.valueOf(r.getDraw().multiplier() - 1));
        RoundScores.settle(lottery, adjustments, student, r, balance, net, "Слоты");
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "SLOTS_SPIN", "SLOTS:" + r.getId(),
                "revision=" + config.getVersion() + ", stake=" + r.getStake() + ", net=" + net);
        return snapshot(student);
    }

    public State transfer(Authentication auth, Transfer request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var r = rounds.findById(request.id()).filter(row -> row.getStudentId().equals(student.getId())
                && row.getRemaining().signum() > 0).orElseThrow(() -> new IllegalStateException("Остаток уже распределён"));
        if (request.source() == CTF) {
            long credit = r.getRemaining().add(r.getCtfCarry()).longValue();
            if (lottery.computeCtfContext(student).ctfScore() + credit > Integer.MAX_VALUE)
                throw new IllegalStateException("Остаток превысит предел баланса CTF. Выигрыш сохранён для переноса.");
        }
        var target = RoundScores.transfer(lottery, adjustments, student, r, request, "Слоты");
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "SLOTS_TRANSFER", "SLOTS:" + r.getId(), target.toString());
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student);
    }

    public State state(Authentication auth) {
        return snapshot(lottery.resolveEligibleStudentWithLock(auth));
    }

    private static Result result(SlotRound r) {
        return new Result(r.getId(), r.getStudentId(), r.getCreatedAt(), r.getStakeSource(), r.getStakeSlot(),
                r.getStake(), SlotEngine.withHighlights(r.getDraw(), SlotEngine.LINES),
                r.getDelta(), r.getRemaining(), r.getCtfCarry(), r.getTransfers());
    }

    private State snapshot(Student student) {
        var cutoff = rounds.historyCutoff(student.getUserId(), false).orElse(Instant.EPOCH);
        // Hidden rounds still guard against replay and carry unallocated points.
        var rows = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        var last = rows.isEmpty() ? null : rows.getFirst();
        var balances = lottery.buildBalances(student);
        var overflow = last != null && last.getRemaining().signum() > 0 ? RoundScores.overflow(last, balances) : null;
        var config = config();
        var table = config.getRules().table();
        return new State(config.getRules().enabled(), config.getVersion(), config.getRules().limits(),
                table.payouts(), table.bonuses(), table.levels(), table.lines(), balances, blocked(student),
                last == null ? null : last.getId(), last == null ? BigDecimal.ZERO : last.getCtfCarry(),
                rows.stream().filter(r -> r.getCreatedAt().isAfter(cutoff)).map(SlotService::result).toList(), overflow);
    }
}
