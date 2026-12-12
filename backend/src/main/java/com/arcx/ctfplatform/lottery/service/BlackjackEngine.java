package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.entity.BlackjackRound.Board;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound.Hand;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.stream.IntStream;

import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.Action.*;

public final class BlackjackEngine {
    private BlackjackEngine() {}

    public enum Action { HIT, STAND, DOUBLE, SPLIT }
    public enum Outcome { BLACKJACK, WIN, PUSH, LOSS }

    // Cards 0..51, ranks A,2,...,10,J,Q,K in each suit.
    static int total(List<Integer> cards) {
        int sum = 0;
        boolean ace = false;
        for (int card : cards) {
            int rank = card % 13 + 1;
            ace |= rank == 1;
            sum += Math.min(rank, 10);
        }
        return ace && sum <= 11 ? sum + 10 : sum;
    }

    static Board deal(Random random, int edge) {
        if (edge < 99) return shuffle(random, edge);
        // At 99%, the remaining 1% are ordinary deals, not guaranteed player wins.
        if (edge == 99 && random.nextInt(100) == 99) return shuffle(random, 0);

        // Check every legal continuation before dealing. Never replace a card in play.
        for (int attempt = 0; attempt < 128; attempt++) {
            Board candidate = shuffle(random, 100);
            if (!finished(candidate) && dealerWinsEveryHand(candidate)) return candidate;
        }
        throw new IllegalStateException("Не удалось подготовить раздачу. Ставка не списана");
    }

    private static boolean dealerWinsEveryHand(Board board) {
        if (finished(board)) {
            return board.hands().stream().allMatch(hand -> outcome(board, hand) == Outcome.LOSS);
        }
        // Include double and split even when today's balance would prohibit them.
        for (Action action : actions(board, true)) {
            if (!dealerWinsEveryHand(play(board, action, true))) return false;
        }
        return true;
    }

    private static Board shuffle(Random random, int edge) {
        List<Integer> deck = new ArrayList<>(IntStream.range(0, 52).boxed().toList());
        Collections.shuffle(deck, random);
        List<Integer> player = List.of(deck.removeLast(), deck.removeLast());
        List<Integer> dealer = List.of(deck.removeLast(), deck.removeLast());
        if (random.nextInt(100) < edge) {
            // Compare two candidate pairs, then return the unused pair before fixing the deck.
            List<Integer> other = List.of(deck.removeLast(), deck.removeLast());
            if (strength(other) > strength(dealer)) {
                deck.addAll(dealer);
                dealer = other;
            } else {
                deck.addAll(other);
            }
            Collections.shuffle(deck, random);
        }
        return initial(deck, dealer, player);
    }

    private static int strength(List<Integer> pair) {
        int n = total(pair);
        if (n >= 17) return n;
        return n <= 11 || pair.stream().anyMatch(c -> c % 13 == 0) ? 2 : 1;
    }

    static Board initial(List<Integer> deck, List<Integer> dealer, List<Integer> player) {
        int turn = total(player) == 21 || total(dealer) == 21 ? 1 : 0;
        return new Board(deck, dealer, List.of(new Hand(player, 1)), turn);
    }

    static boolean finished(Board board) {
        return board.turn() == board.hands().size();
    }

    static int units(Board board) {
        return board.hands().stream().mapToInt(Hand::multiplier).sum();
    }

    static List<Action> actions(Board board, boolean canIncrease) {
        if (finished(board)) return List.of();
        List<Integer> cards = board.hands().get(board.turn()).cards();
        if (!canIncrease || cards.size() != 2) return List.of(HIT, STAND);
        if (board.hands().size() == 1 && cards.getFirst() % 13 == cards.getLast() % 13) {
            return List.of(HIT, STAND, DOUBLE, SPLIT);
        }
        return List.of(HIT, STAND, DOUBLE);
    }

    static Board play(Board board, Action action, boolean canIncrease) {
        if (!actions(board, canIncrease).contains(action)) {
            throw new IllegalArgumentException("Этот ход недоступен. Проверьте ставку и баланс");
        }
        List<Hand> hands = new ArrayList<>(board.hands());
        List<Integer> dealer = new ArrayList<>(board.dealer());
        List<Integer> deck = new ArrayList<>(board.deck());
        int turn = board.turn();
        List<Integer> cards = new ArrayList<>(hands.get(turn).cards());
        switch (action) {
            case SPLIT -> {
                hands.set(0, new Hand(List.of(cards.getFirst(), deck.removeLast()), 1));
                hands.add(new Hand(List.of(cards.getLast(), deck.removeLast()), 1));
                if (cards.getFirst() % 13 == 0) turn = 2;
            }
            case HIT, DOUBLE -> {
                cards.add(deck.removeLast());
                hands.set(turn, new Hand(cards, action == DOUBLE ? 2 : 1));
                if (action == DOUBLE) turn++;
            }
            case STAND -> turn++;
        }
        while (turn < hands.size() && total(hands.get(turn).cards()) >= 21) turn++;
        if (turn == hands.size() && hands.stream().anyMatch(h -> total(h.cards()) <= 21)) {
            while (total(dealer) < 17) dealer.add(deck.removeLast());
        }
        return new Board(deck, dealer, hands, turn);
    }

    static Outcome outcome(Board board, Hand hand) {
        int player = total(hand.cards());
        int dealer = total(board.dealer());
        if (player > 21) return Outcome.LOSS;
        if (player == dealer) return Outcome.PUSH;
        if (player == 21 && hand.cards().size() == 2 && board.hands().size() == 1) return Outcome.BLACKJACK;
        return dealer > 21 || player > dealer ? Outcome.WIN : Outcome.LOSS;
    }

    static BigDecimal net(Board board, BigDecimal stake) {
        if (!finished(board)) throw new IllegalStateException("Раздача ещё идёт");
        BigDecimal result = BigDecimal.ZERO;
        for (Hand hand : board.hands()) {
            BigDecimal wager = stake.multiply(BigDecimal.valueOf(hand.multiplier()));
            result = result.add(switch (outcome(board, hand)) {
                case LOSS -> wager.negate();
                case PUSH -> BigDecimal.ZERO;
                case WIN -> wager;
                case BLACKJACK -> wager.multiply(new BigDecimal("1.5"));
            });
        }
        return result;
    }
}
