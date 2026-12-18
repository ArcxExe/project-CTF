package com.arcx.ctfplatform.poker;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;

import java.math.BigInteger;
import java.util.*;

final class PokerWallet {
    public long version, profit;
    public List<Lot> lots = new ArrayList<>();
    public Map<Integer, Long> lostCredit = new HashMap<>();

    static class Lot {
        public UUID id = UUID.randomUUID();
        public LotteryStakeSource source;
        public Integer slot;
        public UUID competition;
        public int rate;
        public long funded, lost;
        public double originalMax;
    }
    long balance() { return profit + lots.stream().mapToLong(l -> l.funded).sum(); }

    Lot deposit(LotteryStakeSource source, Integer slot, UUID competition, int rate, long chips) {
        var lot = lots.stream().filter(l -> l.source == source && Objects.equals(l.slot, slot)
                && Objects.equals(l.competition, competition) && l.rate == rate).findFirst().orElse(null);
        if (lot == null) {
            lot = new Lot();
            lot.source = source; lot.slot = slot; lot.competition = competition; lot.rate = rate;
            lots.add(lot);
        }
        lot.funded = Math.addExact(lot.funded, chips);
        return lot;
    }

    // Keep losses attached to the original deposit even across withdrawals and later top-ups.
    void settle(long net) {
        long before = balance();
        boolean recover = net > 0;
        long amount = Math.abs(net);
        if (!recover) {
            long spent = Math.min(amount, profit);
            profit -= spent; amount -= spent;
        }
        long total = lots.stream().mapToLong(l -> recover ? l.lost : l.funded).sum();
        if (amount > total) {
            if (!recover) throw new IllegalStateException("Недостаточно фишек");
            profit += amount - total;
            amount = total;
        }
        long assigned = 0, weight = 0;
        for (Lot l : lots) {
            if (total == 0) break;
            weight += recover ? l.lost : l.funded;
            long next = BigInteger.valueOf(amount).multiply(BigInteger.valueOf(weight))
                    .divide(BigInteger.valueOf(total)).longValueExact();
            long delta = (next - assigned) * (recover ? 1 : -1);
            l.funded += delta;
            l.lost -= delta;
            assigned = next;
        }
        if (balance() != before + net) throw new IllegalStateException("Ошибка баланса");
    }
}
