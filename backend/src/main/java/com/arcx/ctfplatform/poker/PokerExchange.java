package com.arcx.ctfplatform.poker;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.repository.*;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

@Service
@Transactional
@RequiredArgsConstructor
class PokerExchange {
    private final PokerStore store;
    private final LotteryService scores;
    private final StudentLabRepository labs;
    private final LabScoreRepository totals;
    private final LabScoreService labScores;
    private final ScoreAdjustmentRepository adjustments;
    private final BlackjackRoundRepository blackjack;
    private final LotterySpinRepository spins;

    record Transfer(long revision, long version, boolean deposit, UUID lotId, @NotNull LotteryStakeSource source,
                    Integer slot, @NotNull @Positive @Digits(integer=10, fraction=2) BigDecimal points,
                    @NotNull BigDecimal expected, boolean confirmed) {}
    record Target(LotteryStakeSource source, Integer slot, String label, double current, double max,
                  boolean accepted, int rate) {}
    record View(long revision, long version, boolean canDeposit, long balance, long profit, UUID competition,
                List<PokerWallet.Lot> lots, List<Target> targets) {}

    private List<Target> targets(StudentLotteryBalancesDto b, PokerStore.Settings cfg) {
        var result = new ArrayList<Target>();
        result.add(new Target(LotteryStakeSource.CTF, null, "CTF", b.ctf(), Integer.MAX_VALUE, false, cfg.ctf()));
        for (var l : b.labs())
            result.add(new Target(LotteryStakeSource.LAB, l.slot(), l.label(), l.current(), l.max(), l.accepted(), cfg.lab()));
        for (var k : b.kts())
            result.add(new Target(LotteryStakeSource.KT, k.slot(), k.label(), k.current(),
                    Math.min(k.max(), KtScoreCalculator.MAX_MANUAL_KT_SCORE), false, cfg.kt()));
        return result;
    }

    View wallet(Authentication auth) {
        var config = store.config(false);
        var s = scores.resolveEligibleStudentWithLock(auth);
        var a = store.account(s.getId(), false);
        var w = a.wallet();
        boolean deposit = config.settings().allows(s.getId(), s.getGroupId()) && !config.settings().practiceOnly();
        if (!deposit && w.balance() == 0) throw new IllegalStateException("Обмен закрыт");
        var context = scores.computeCtfContext(s);
        var balances = scores.buildBalances(s, context);
        return new View(config.revision(), w.version, deposit && a.room() == null, w.balance(), w.profit,
                context.activeCompId(), w.lots, targets(balances, config.settings()));
    }

    void exchange(Authentication auth, Transfer req) {
        var config = store.config(false);
        var s = scores.resolveEligibleStudentWithLock(auth);
        var id = s.getId();
        var a = store.account(id, true);
        var w = a.wallet();
        if (req.version != w.version || req.revision != config.revision())
            throw new IllegalStateException("Баланс или курс изменился. Обновите кошелёк");
        scores.requireNoFlight(s);
        scores.requireNoPendingDrop(s);
        if (a.room() != null || blackjack.existsByStudentIdAndFinishedAtIsNull(id)
                || spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(id, LotterySpinStatus.PENDING_TARGET).isPresent())
            throw new IllegalStateException("Перед обменом покиньте стол и завершите игры в Додепе");
        var ctx = scores.computeCtfContext(s);
        Target t = targets(scores.buildBalances(s, ctx), config.settings()).stream()
                .filter(v -> v.source == req.source && Objects.equals(v.slot, req.slot)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Некорректная работа"));
        if (BigDecimal.valueOf(t.current).compareTo(req.expected) != 0)
            throw new IllegalStateException("Оценка изменилась. Проверьте сумму заново");
        var next = req.points.multiply(BigDecimal.valueOf(req.deposit ? -1 : 1)).add(req.expected);
        if (t.source == LotteryStakeSource.CTF && req.points.stripTrailingZeros().scale() > 0)
            throw new IllegalArgumentException("Укажите целые баллы CTF");

        UUID competition = t.source == LotteryStakeSource.CTF ? ctx.activeCompId() : null;
        PokerWallet.Lot lot = null;
        if (req.lotId != null) {
            lot = w.lots.stream().filter(l -> l.id.equals(req.lotId) && l.source == t.source && Objects.equals(l.slot, t.slot)).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Взнос можно вернуть только на исходную работу или соревнование"));
            competition = lot.competition;
        }
        int rate = lot == null ? t.rate : lot.rate;
        double max = lot != null && t.source == LotteryStakeSource.KT ? Math.max(t.max, lot.originalMax) : t.max;
        if (next.signum() < 0 || (!req.deposit && next.compareTo(BigDecimal.valueOf(max)) > 0))
            throw new IllegalArgumentException("Сумма выходит за границы доступных баллов");
        long chips;
        try { chips = req.points.multiply(BigDecimal.valueOf(rate)).longValueExact(); }
        catch (ArithmeticException e) { throw new IllegalArgumentException("Количество фишек должно быть целым"); }
        if (chips <= 0) throw new IllegalArgumentException("Укажите положительную сумму");
        if (req.deposit) {
            if (lot != null || !config.settings().allows(s.getId(), s.getGroupId()) || config.settings().practiceOnly())
                throw new IllegalStateException("Пополнение закрыто");
            var added = w.deposit(t.source, t.slot, competition, rate, chips);
            added.originalMax = Math.max(added.originalMax, t.current);
        } else if (lot != null && lot.funded >= chips) {
            lot.funded -= chips;
            if (lot.funded == 0 && lot.lost == 0) w.lots.remove(lot);
        } else if (lot == null && w.profit >= chips) {
            w.profit -= chips;
        } else throw new IllegalArgumentException("Недостаточно доступных фишек");

        switch (t.source) {
            case CTF -> adjustments.save(ScoreAdjustment.builder().studentId(id).competitionId(competition)
                    .points((req.deposit ? -1 : 1) * req.points.intValueExact()).reason("Обмен фишек в покере").build());
            case KT -> scores.applyKtMutation(s, t.slot, next.doubleValue());
            case LAB -> changeLab(s, t, next.doubleValue(), req, w, lot != null);
        }
        store.save(id, w, null);
        store.log(id, req.deposit ? "DEPOSIT" : lot == null ? "PROFIT" : "RETURN", req.deposit ? chips : -chips,
                w, Map.of("title", t.label, "points", req.points, "rate", rate, "confirmed", req.confirmed));
        scores.broadcastLeaderboardUpdate();
    }

    private void changeLab(Student s, Target t, double next, Transfer req, PokerWallet w, boolean isReturn) {
        var manual = totals.findByStudentId(s.getId()).filter(total -> total.isManualScoreOverride());
        if (manual.isPresent() && req.points.stripTrailingZeros().scale() > 0)
            throw new IllegalArgumentException("При ручном итоге по ЛР доступен обмен только целых баллов");
        boolean passes = LabScoreService.isSummaryScoreAccepted(next, LabScoreService.getLabSpec(t.slot));
        boolean risk = req.deposit && t.accepted && !passes;
        if (risk && !req.confirmed) throw new IllegalArgumentException("Подтвердите риск потери зачёта по ЛР");
        var previous = w.lostCredit.remove(t.slot);
        boolean recoverable = previous != null && labs.findByStudentIdAndLabNumber(s.getId(), t.slot)
                .filter(l -> !l.isAccepted() && l.getUpdatedAt().toEpochMilli() == previous).isPresent();
        boolean restoreAccepted = recoverable && !req.deposit && passes;
        String reason = req.deposit
                ? "Обмен баллов ЛР на фишки покера"
                : (isReturn ? "Возврат взноса из покера в ЛР" : "Вывод выигрыша из покера в ЛР");
        scores.applyLabMutation(s, t.slot, next, req.deposit, restoreAccepted,
                com.arcx.ctfplatform.students.entity.lab.LabHistorySource.POKER, reason);
        var lab = labs.findByStudentIdAndLabNumber(s.getId(), t.slot).orElseThrow();
        if (!restoreAccepted && (risk || recoverable)) {
            labs.flush();
            w.lostCredit.put(t.slot, lab.getUpdatedAt().toEpochMilli());
        }
    }
}
