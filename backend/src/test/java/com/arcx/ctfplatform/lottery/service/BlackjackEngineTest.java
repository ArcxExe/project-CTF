package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.entity.BlackjackRound.Board;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Random;

import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.*;
import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.Action.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BlackjackEngineTest {
    private static final BigDecimal BET = BigDecimal.TEN;

    @Test
    void acesNaturalsAndPush() {
        assertThat(total(List.of(0, 13, 8))).isEqualTo(21);
        assertThat(total(List.of(0, 13, 8, 9))).isEqualTo(21);
        Board natural = initial(List.of(), List.of(9, 7), List.of(0, 12));
        assertThat(net(natural, BET)).isEqualByComparingTo("15");
        assertThat(net(initial(List.of(), List.of(13, 11), List.of(0, 12)), BET)).isZero();
        assertThat(net(initial(List.of(), List.of(13, 11), List.of(9, 12)), BET)).isEqualByComparingTo("-10");
        assertThatThrownBy(() -> play(natural, HIT, true)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void dealerStandsOnSoft17AndDrawsUntil17Otherwise() {
        Board soft = initial(List.of(1), List.of(0, 5), List.of(9, 6));
        assertThat(net(play(soft, STAND, false), BET)).isZero();
        Board low = initial(List.of(10, 1), List.of(9, 3), List.of(8, 6));
        assertThat(net(play(low, STAND, false), BET)).isEqualByComparingTo("10");
        assertThat(net(play(play(soft, HIT, true), STAND, false), BET)).isEqualByComparingTo("10");
    }

    @Test
    void splitDoubleAndBustSettleOnce() {
        Board pair = initial(List.of(12, 11, 10, 2), List.of(9, 7), List.of(8, 21));
        assertThat(actions(pair, false)).containsExactly(HIT, STAND);
        Board split = play(pair, SPLIT, true);
        assertThat(actions(split, true)).doesNotContain(SPLIT);
        Board doubled = play(split, DOUBLE, true);
        assertThat(doubled.turn()).isOne();
        assertThat(units(doubled)).isEqualTo(3);
        assertThat(net(play(doubled, STAND, false), BET)).isEqualByComparingTo("-10");
        Board aces = initial(List.of(11, 12), List.of(9, 7), List.of(0, 13));
        assertThat(net(play(aces, SPLIT, true), BET)).isEqualByComparingTo("20");
    }

    @Test
    void biasChangesDealerFrequencyWithoutDuplicatingCardsOrChangingPlayerPair() {
        Random plain = new Random(42);
        Random biased = new Random(42);
        int wins = 0;
        int biasedWins = 0;
        for (int i = 0; i < 5000; i++) {
            long seed = plain.nextLong();
            Board a = deal(new Random(seed), 0);
            biased.setSeed(seed);
            Board b = deal(biased, 98);
            assertThat(b.hands()).isEqualTo(a.hands());
            HashSet<Integer> all = new HashSet<>(b.deck());
            all.addAll(b.dealer());
            all.addAll(b.hands().getFirst().cards());
            assertThat(all).hasSize(52);
            if (playToSeventeen(a).signum() < 0) wins++;
            if (playToSeventeen(b).signum() < 0) biasedWins++;
        }
        assertThat(biasedWins).isGreaterThan(wins + 150);
    }

    @Test
    void nearMaximumLeavesOnePercentOfDealsUnbiased() {
        Random seeds = new Random(99);
        int ordinary = 0;
        int wins = 0;
        for (int i = 0; i < 10000; i++) {
            long seed = seeds.nextLong();
            Random reference = new Random(seed);
            int roll = reference.nextInt(100);
            Board board = deal(new Random(seed), 99);
            if (roll == 99) {
                ordinary++;
                assertThat(board).isEqualTo(deal(reference, 0));
                if (playToSeventeen(board).signum() > 0) wins++;
            } else {
                checkAllPaths(board);
            }
        }
        assertThat(ordinary).isBetween(60, 140);
        assertThat(wins).isBetween(1, 99);
    }

    @Test
    void maximumAlwaysLeavesAPlayableHandButNoWinningOrTiedPath() {
        Random random = new Random(38);
        int pairs = 0;
        for (int i = 0; i < 1000; i++) {
            Board board = deal(random, 100);
            assertThat(finished(board)).isFalse();
            if (actions(board, true).contains(SPLIT)) pairs++;
            HashSet<Integer> all = new HashSet<>(board.deck());
            all.addAll(board.dealer());
            all.addAll(board.hands().getFirst().cards());
            assertThat(all).hasSize(52);
            checkAllPaths(board);
        }
        assertThat(pairs).isPositive();
    }

    private void checkAllPaths(Board board) {
        if (finished(board)) {
            assertThat(net(board, BET)).isEqualByComparingTo(BET.multiply(BigDecimal.valueOf(-units(board))));
            return;
        }
        for (Action action : actions(board, true)) checkAllPaths(play(board, action, true));
    }

    private BigDecimal playToSeventeen(Board board) {
        while (!finished(board)) {
            board = play(board, total(board.hands().getFirst().cards()) < 17 ? HIT : STAND, false);
        }
        return net(board, BET);
    }
}
