package com.arcx.ctfplatform.poker;

import org.junit.jupiter.api.Test;

import java.util.*;
import static com.arcx.ctfplatform.poker.Holdem.*;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;
import static org.assertj.core.api.Assertions.*;

class PokerTest {
    private Table table(int... stacks) {
        Table t = new Table();
        t.blind = 10; t.seconds = 30;
        for (int stack : stacks) {
            Seat s = new Seat(UUID.randomUUID(), "Player", stack);
            s.ready = true;
            t.seats.add(s);
        }
        t.start(0);
        return t;
    }
    @Test
    void aNewSeatFillsTheGapAndKeepsTheButtonOnTheSamePlayer() {
        var table = new Table();
        for (int i = 0; i < 4; i++) table.sit(new Seat(UUID.randomUUID(), "P" + i, 100));
        table.dealer = 2;
        var button = table.seats.get(2);
        table.remove(table.seats.get(1));
        assertThat(table.seats).extracting(s -> s.slot).containsExactly(0,2,3);
        table.sit(new Seat(UUID.randomUUID(),"Next",100));
        assertThat(table.seats).extracting(s -> s.slot).containsExactly(0,1,2,3);
        assertThat(table.seats.get(table.dealer)).isSameAs(button);
    }

    @Test
    void categoriesAndKickers() {
        assertThat(best(List.of(0,1,2,3,4,30,45)) / 759375).isEqualTo(8);
        assertThat(best(List.of(0,14,2,3,4))).isLessThan(best(List.of(1,2,3,4,18)));
        assertThat(best(List.of(0,13,26,39,12))).isGreaterThan(best(List.of(0,13,26,39,11)));
        assertThat(best(List.of(0,13,26,12,25,38,5)) / 759375).isEqualTo(6);
    }
    @Test
    void shortAllInDoesNotReopenRaiseAndSidePotGoesToSecondBest() {
        Table t = table(100, 35, 100);
        var a = t.seats.get(0); var b = t.seats.get(1); var c = t.seats.get(2);
        t.act(a.id, Action.RAISE, 30, 0);
        t.act(b.id, Action.ALL_IN, 0, 0);
        t.act(c.id, Action.CALL, 0, 0);
        assertThatThrownBy(() -> t.act(a.id, Action.RAISE, 90, 0)).isInstanceOf(IllegalArgumentException.class);
        t.act(a.id, Action.CALL, 0, 0);
        assertThat(t.turn).isEqualTo(2);
        t.act(c.id, Action.ALL_IN, 0, 0);
        b.cards = List.of(0,13); a.cards = List.of(12,25); c.cards = List.of(11,24);
        t.board = new ArrayList<>(List.of(1,17,33));
        t.deck = new ArrayList<>(List.of(9, 22, 19, 31));
        t.act(a.id, Action.CALL, 0, 0);
        assertThat(t.live).isFalse();
        assertThat(b.stack).isEqualTo(105);
        assertThat(a.stack).isEqualTo(130);
        assertThat(c.stack).isZero();
    }
    @Test
    void highlightsOnlyMadeCardsFromTheBestFive() {
        var board = List.of(0, 13, 11, 5, 30);
        assertThat(combination(board, List.of(8, 9)).cards()).containsExactly(0, 11, 5, 8, 9);
        assertThat(combination(board, List.of(8, 22)).cards()).containsExactly(0, 13);
        assertThat(combination(board, List.of(26, 39)).cards()).containsExactly(0, 13, 26, 39);
        assertThat(combination(board, List.of(24, 37)).cards()).containsExactlyInAnyOrder(0, 13, 11, 24, 37);
        assertThat(combination(List.of(0, 14, 2, 3, 4), List.of(9, 11)).cards()).containsExactly(0, 3, 4, 9, 11);
        assertThat(combination(List.of(0, 14, 2, 3, 4), List.of(22, 35)).cards()).containsExactly(0, 14, 2, 3, 4);
        assertThat(combination(List.of(0, 14, 6), List.of(20, 12)).cards()).containsExactly(0);
    }

    @Test
    void splitPotExcludesUncalledChips() {
        var t = table(200, 100);
        var first = t.seats.getFirst();
        t.act(first.id, Action.ALL_IN, 0, 0);
        first.cards = List.of(16, 21);
        t.seats.getLast().cards = List.of(25, 38);
        t.deck = new ArrayList<>(List.of(0, 7, 12, 6, 11, 10, 9, 5));
        t.act(t.seats.getLast().id, Action.CALL, 0, 0);
        assertThat(t.awards).extracting(Award::amount).containsExactly(100L,100L);
        assertThat(first.stack).isEqualTo(200);
        assertThat(t.log).contains("Player · Получено 100", "Player · Возврат 100");
        assertThat(t.awards.getFirst().combination().cards()).containsExactlyInAnyOrderElementsOf(t.board);
    }

    @Test
    void headsUpAndTimeout() {
        var t = table(200,200);
        assertThat(t.turn).isEqualTo(t.dealer);
        assertThat(t.deadline).isEqualTo(90000);
        t.timeout(90000);
        assertThat(t.live).isFalse();
        assertThat(t.showdown).isFalse();
        assertThat(t.awards.getFirst().cards()).isEmpty();
        assertThat(t.awards.getFirst().combination()).isNull();
        assertThat(t.seats.getFirst().stack).isEqualTo(195);
    }
    @Test
    void timeoutFoldsEvenWhenCheckingIsFreeAndTheOthersContinue() {
        var t = table(200,200,200);
        t.act(t.seats.get(0).id, Action.CALL, 0, 0);
        t.act(t.seats.get(1).id, Action.CALL, 0, 0);
        var bb = t.seats.get(2);
        assertThat(t.call(bb)).isZero();
        t.timeout(t.deadline);
        assertThat(bb.folded).isTrue();
        assertThat(bb.leaving).isFalse();
        assertThat(bb.bank).isZero();
        assertThat(t.board).hasSize(3);
        assertThat(t.live).isTrue();
        assertThat(t.turn).isEqualTo(1);
        t.act(t.seats.get(1).id, Action.FOLD, 0, t.deadline - 1);
        assertThat(t.live).isFalse();
        assertThat(t.seats).hasSize(3);
    }

    @Test
    void conservesChipsAndTerminates() {
        Random rng = new Random(39);
        for (int i = 0; i < 500; i++) {
            var t = table(rng.ints(2 + rng.nextInt(5), 10, 401).toArray());
            int turns = 0;
            while (t.live) {
                assertThat(++turns).isLessThan(200);
                var s = t.seats.get(t.turn);
                var action = t.call(s) > 0 ? Action.CALL : Action.CHECK;
                if (rng.nextInt(7) == 0) action = Action.FOLD;
                else if (t.mayRaise(s) && rng.nextBoolean()) action = t.minimum() < s.bet + s.stack && rng.nextBoolean()
                        ? Action.RAISE : Action.ALL_IN;
                t.act(s.id, action, t.minimum(), 1);
            }
            assertThat(t.seats.stream().mapToLong(s -> s.stack-s.start).sum()).isZero();
        }
    }
    @Test
    void onlyNetProfitIsFreelyTransferable() {
        PokerWallet w = new PokerWallet();
        w.deposit(CTF, null, null, 10, 200);
        w.deposit(LAB, 1, null, 100, 100);
        w.settle(-90);
        assertThat(w.lots).extracting(l -> l.funded).containsExactly(140L,70L);
        w.deposit(KT, 2, null, 100, 50);
        w.settle(100);
        assertThat(w.profit).isEqualTo(10);
        w.settle(-5);
        assertThat(w.profit).isEqualTo(5);
        assertThat(w.balance()).isEqualTo(355);
    }
}
