package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.*;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;

// Apply the net result once, then distribute any excess among eligible targets.
final class RoundScores {
    private RoundScores() {}

    static LabHistorySource resolveLabHistorySource(DistributableRound r) {
        if (r instanceof BlackjackRound) return LabHistorySource.BLACKJACK;
        if (r instanceof RouletteSpin) return LabHistorySource.ROULETTE;
        if (r instanceof SlotRound) return LabHistorySource.SLOTS;
        if (r instanceof CrashRound) return LabHistorySource.CRASH;
        return LabHistorySource.LOTTERY;
    }

    record Balance(BigDecimal current, BigDecimal max) {
        Balance(double value, double cap) {
            this(BigDecimal.valueOf(value), BigDecimal.valueOf(cap));
        }
    }

    static Balance balance(DistributableRound r, StudentLotteryBalancesDto balances) {
        return balance(r.getStakeSource(), r.getStakeSlot(), balances);
    }

    static Balance balance(LotteryStakeSource source, Integer slot, StudentLotteryBalancesDto balances) {
        if (source == CTF && slot == null) return new Balance(balances.ctf(), Integer.MAX_VALUE);
        if (slot != null && slot > 0) {
            if (source == LAB && slot <= balances.labs().size()) {
                StudentLotteryBalancesDto.LabBalanceDto lab = balances.labs().get(slot - 1);
                return new Balance(lab.current(), lab.max());
            }
            if (source == KT && slot <= balances.kts().size()) {
                StudentLotteryBalancesDto.KtBalanceDto kt = balances.kts().get(slot - 1);
                return new Balance(kt.current(), Math.min(kt.max(), KtScoreCalculator.MAX_MANUAL_KT_SCORE));
            }
        }
        throw new IllegalArgumentException("Неверный источник баллов");
    }

    static Overflow overflow(DistributableRound r, StudentLotteryBalancesDto balances) {
        if (r == null) return null;
        BigDecimal left = r.getRemaining();
        List<Target> targets = new ArrayList<>();
        for (var lab : balances.labs()) {
            addTarget(targets, LAB, lab.slot(), new Balance(lab.current(), lab.max()), left);
        }
        for (var kt : balances.kts()) {
            addTarget(targets, KT, kt.slot(),
                    new Balance(kt.current(), Math.min(kt.max(), KtScoreCalculator.MAX_MANUAL_KT_SCORE)), left);
        }
        if (targets.stream().anyMatch(t -> t.source() == r.getStakeSource())) {
            targets.removeIf(t -> t.source() != r.getStakeSource());
        } else {
            var credit = r instanceof CarryRound round
                    ? left.add(round.getCtfCarry()).setScale(0, RoundingMode.DOWN)
                    : left.setScale(0, RoundingMode.HALF_UP).max(BigDecimal.ONE);
            targets.add(new Target(CTF, null, credit));
        }
        return new Overflow(r.getId(), r.getVersion(), r.getStakeSource(), r.getStakeSlot(), left, targets);
    }

    private static void addTarget(List<Target> targets, LotteryStakeSource source, int slot, Balance balance, BigDecimal left) {
        BigDecimal amount = balance.max().subtract(balance.current()).min(left).setScale(2, RoundingMode.HALF_UP);
        if (amount.signum() > 0) targets.add(new Target(source, slot, amount));
    }

    static Target transfer(LotteryService lottery, ScoreAdjustmentRepository adjustments, Student student,
                           DistributableRound r, Transfer request, String game) {
        if (r == null || !r.getId().equals(request.id()) || r.getVersion() != request.version()) {
            throw new IllegalStateException("Остаток уже изменился. Обновите страницу");
        }
        var context = lottery.computeCtfContext(student);
        var balances = lottery.buildBalances(student, context);
        Target target = overflow(r, balances).targets().stream()
                .filter(t -> t.source() == request.source() && Objects.equals(t.slot(), request.slot()))
                .findFirst().orElseThrow(() -> new IllegalArgumentException("Выберите доступную цель переноса"));
        BigDecimal previous = balance(target.source(), target.slot(), balances).current();
        BigDecimal next = previous.add(target.amount());
        switch (target.source()) {
            case LAB -> lottery.applyLabMutation(student, target.slot(), next.doubleValue(), false,
                    resolveLabHistorySource(r), game + " «Додеп» (перенос остатка)");
            case KT -> lottery.applyKtMutation(student, target.slot(), next.doubleValue());
            case CTF -> {
                if (r instanceof CarryRound round) {
                    round.setCtfCarry(round.getCtfCarry().add(r.getRemaining()).subtract(target.amount()));
                }
                if (target.amount().signum() > 0) {
                    adjustments.save(ScoreAdjustment.builder().studentId(student.getId())
                            .competitionId(context.activeCompId()).points(target.amount().intValueExact())
                            .reason(game + " «Додеп» (перенос остатка)").build());
                }
            }
        }
        var transfers = new ArrayList<>(r.getTransfers());
        transfers.add(new LotteryAllocation(target.source(), target.slot(), target.amount().doubleValue(),
                previous.doubleValue(), next.doubleValue()));
        r.setTransfers(transfers);
        r.setDelta(r.getDelta().add(target.amount()));
        r.setRemaining(target.source() == CTF ? BigDecimal.ZERO : r.getRemaining().subtract(target.amount()));
        return target;
    }

    static void settle(LotteryService lottery, ScoreAdjustmentRepository adjustments, Student student,
                       DistributableRound r, Balance balance, BigDecimal net, String game) {
        BigDecimal room = balance.max().subtract(balance.current()).max(BigDecimal.ZERO);
        BigDecimal delta = net.min(room).max(balance.current().negate()).setScale(2, RoundingMode.HALF_UP);
        r.setDelta(delta);
        if (net.signum() > 0 && r.getStakeSource() != CTF) {
            r.setRemaining(net.subtract(delta).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP));
        }
        // Apply only the net result. A push must never change lab acceptance or KT overrides.
        if (delta.signum() != 0) {
            double target = balance.current().add(delta).doubleValue();
            switch (r.getStakeSource()) {
                case CTF -> adjustments.save(ScoreAdjustment.builder().studentId(student.getId())
                        .competitionId(r.getCompetitionId()).points(delta.intValueExact())
                        .reason(game + " «Додеп»").build());
                case LAB -> lottery.applyLabMutation(student, r.getStakeSlot(), target, delta.signum() < 0,
                        resolveLabHistorySource(r), game + " «Додеп»");
                case KT -> lottery.applyKtMutation(student, r.getStakeSlot(), target);
            }
            lottery.broadcastLeaderboardUpdate();
        }
    }
}
