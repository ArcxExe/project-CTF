package com.arcx.ctfplatform.poker;

import java.util.*;
import java.security.SecureRandom;
import java.util.stream.IntStream;

/** Cards share the blackjack renderer's encoding: four suits, ace through king. */
final class Holdem {
    private static final SecureRandom RNG = new SecureRandom();
    static final List<String> RANKS = List.of("Старшая карта", "Пара", "Две пары", "Тройка", "Стрит",
            "Флеш", "Фулл-хаус", "Каре", "Стрит-флеш");
    enum Action { FOLD, CHECK, CALL, RAISE, ALL_IN }
    static final List<String> STREETS = List.of("Префлоп", "Флоп", "Тёрн", "Ривер");

    // Base 15 leaves one digit per kicker. Compare the best five of up to seven cards.
    private static int rank(int kind, int... values) {
        int n = kind;
        for (int i = 0; i < 5; i++) n = n * 15 + (i < values.length ? values[i] : 0);
        return n;
    }
    record Combination(String rank, List<Integer> cards) {}
    record Award(String name, long amount, List<Integer> cards, Combination combination) {}

    static int best(List<Integer> cards) { return best(cards, null); }
    private static int best(List<Integer> cards, List<Integer> selected) {
        int best = 0;
        for (int i = 0; i < cards.size(); i++)
            for (int j = i+1; j < cards.size(); j++)
                for (int k = j+1; k < cards.size(); k++)
                    for (int l = k+1; l < cards.size(); l++)
                        for (int m = l+1; m < cards.size(); m++) {
                            int[] hand = {cards.get(i), cards.get(j), cards.get(k), cards.get(l), cards.get(m)};
                            int value = five(hand);
                            if (value <= best) continue;
                            best = value;
                            if (selected != null) {
                                selected.clear();
                                for (int card : hand) selected.add(card);
                            }
                        }
        return best;
    }
    static Combination combination(List<Integer> board, List<Integer> pocket) {
        if (board.size() < 3 || pocket.size() != 2) return null;
        var cards = new ArrayList<>(board);
        cards.addAll(pocket);
        var selected = new ArrayList<Integer>(5);
        int kind = best(cards, selected) / 759375;
        // Kickers break ties, but aren't part of the pair, trips or quads being highlighted.
        if (kind == 0) {
            int high = Collections.max(selected, Comparator.comparingInt(c -> (c + 12) % 13));
            return new Combination(RANKS.get(kind), List.of(high));
        }
        if (kind <= 3 || kind == 7) {
            int[] counts = new int[13];
            for (int card : selected) counts[card % 13]++;
            selected.removeIf(card -> counts[card % 13] == 1);
        }
        return new Combination(RANKS.get(kind), selected);
    }
    private static int five(int... cards) {
        int[] count = new int[15];
        boolean flush = true;
        for (int c : cards) {
            count[c % 13 == 0 ? 14 : c % 13 + 1]++;
            flush &= c / 13 == cards[0] / 13;
        }
        int quad = 0, trips = 0, pair = 0, low = 0, n = 0;
        int[] singles = new int[5];
        for (int r = 14; r >= 2; r--) {
            switch (count[r]) {
                case 4 -> quad = r;
                case 3 -> trips = r;
                case 2 -> { if (pair == 0) pair = r; else low = r; }
                case 1 -> singles[n++] = r;
            }
        }
        if (n == 5) {
            int high = singles[0] - singles[4] == 4 ? singles[0]
                    : singles[0] == 14 && singles[1] == 5 && singles[4] == 2 ? 5 : 0;
            if (high > 0) return rank(flush ? 8 : 4, high);
            return rank(flush ? 5 : 0, singles);
        }
        if (quad > 0) return rank(7, quad, singles[0]);
        if (trips > 0 && pair > 0) return rank(6, trips, pair);
        if (trips > 0) return rank(3, trips, singles[0], singles[1]);
        if (low > 0) return rank(2, pair, low, singles[0]);
        return rank(1, pair, singles[0], singles[1], singles[2]);
    }

    static class Seat {
        public UUID id;
        public UUID seatKey;
        public long joinOrder;
        public String name;
        public long stack, start, paid, bet, won, actedAt = -1;
        public int bank = 60;
        public int awardIndex = -1;
        public int slot = -1;
        public List<String> actions = new ArrayList<>();
        public boolean ready, folded, leaving, accessRevoked, kickPending;
        public List<Integer> cards = new ArrayList<>();
        public String last = "";
        public Seat() {}
        Seat(UUID id, String name, long stack) {
            this.id = id; this.name = name; this.stack = stack;
            this.seatKey = UUID.randomUUID();
        }
        // Cards fix membership for the whole hand, regardless of an all-in or a later rebuy.
        boolean dealt() { return !cards.isEmpty(); }
        boolean inPlay() { return dealt() && !folded; }
        boolean canAct() { return inPlay() && stack > 0; }
        void pay(long chips) {
            if (chips < 0 || chips > stack) throw new IllegalArgumentException("Недостаточно фишек");
            stack -= chips; paid += chips; bet += chips;
        }
    }

    static class Table {
        public UUID id = UUID.randomUUID(), groupId, creatorId;
        public Long provisionalHostCutoff;
        public String title;
        public String passwordHash;
        public boolean practice, live, showdown, closing;
        public int capacity, blind, seconds, hand, street, dealer = -1, turn = -1;
        public long version, price, increment, deadline, updated;
        public List<Seat> seats = new ArrayList<>();
        public List<Integer> deck = new ArrayList<>(), board = new ArrayList<>();
        public List<String> log = new ArrayList<>();
        public List<Award> awards = new ArrayList<>();

        Seat find(UUID player) {
            return seats.stream().filter(s -> s.id.equals(player)).findFirst().orElse(null);
        }
        // Keep the current host until they leave. A replacement must be staying for the next hand.
        void ensureHost() {
            if (closing) return;
            var candidates = seats.stream().filter(s -> !s.leaving && !s.accessRevoked && !s.kickPending).toList();
            if (candidates.stream().anyMatch(s -> s.id.equals(creatorId))) return;
            var next = candidates.stream()
                    .min(Comparator.comparing((Seat s) -> !s.ready).thenComparingLong(s -> s.joinOrder))
                    .orElse(null);
            creatorId = next == null ? null : next.id;
            // When nobody is ready the oldest seat may itself be idle. Allow the first
            // remaining player to ready up to take over until the interim host acts.
            provisionalHostCutoff = candidates.size() > 1 && !next.ready
                    ? candidates.stream().mapToLong(s -> s.joinOrder).max().orElseThrow() : null;
        }
        void confirmHost(Seat actor) {
            if (provisionalHostCutoff == null) return;
            if (actor.id.equals(creatorId)) provisionalHostCutoff = null;
            else if (actor.ready && actor.joinOrder <= provisionalHostCutoff) {
                creatorId = actor.id;
                provisionalHostCutoff = null;
            }
        }
        // Keep physical seats stable for every viewer, including after a vacancy is filled.
        void sit(Seat seat) {
            long lastOrder = seats.stream().mapToLong(s -> s.joinOrder).max().orElse(0);
            seat.joinOrder = Math.max(lastOrder, provisionalHostCutoff == null ? 0 : provisionalHostCutoff) + 1;
            int index = 0;
            while (index < seats.size() && seats.get(index).slot == index) index++;
            seat.slot = index;
            if (index <= dealer) dealer++;
            if (index <= turn) turn++;
            seats.add(index, seat);
            ensureHost();
        }
        void remove(Seat seat) {
            if (live && seat.dealt()) throw new IllegalStateException("Идёт раздача");
            int pos = seats.indexOf(seat);
            if (pos <= dealer) dealer--;
            if (pos < turn) turn--;
            seats.remove(pos);
            ensureHost();
        }
        boolean readyToStart() {
            if (live || closing) return false;
            int count = 0;
            for (Seat s : seats) {
                if (s.stack < blind) continue;
                if (!s.ready) return false;
                count++;
            }
            return count >= 2;
        }
        void start(long now) {
            if (!readyToStart()) throw new IllegalStateException("Стол не готов");
            var playing = new ArrayList<Integer>();
            for (int offset = 1; offset <= seats.size(); offset++) {
                int index = (dealer + offset) % seats.size();
                if (seats.get(index).stack >= blind) playing.add(index);
            }
            dealer = playing.getFirst();
            hand++; live = true; showdown = false; street = 0; price = increment = blind;
            log.clear(); board.clear(); awards.clear();
            deck = new ArrayList<>(IntStream.range(0, 52).boxed().toList());
            Collections.shuffle(deck, RNG);
            for (Seat s : seats) {
                s.ready = s.folded = false;
                s.awardIndex = -1;
                s.actions.clear();
                s.start = s.stack; s.won = s.paid = s.bet = 0; s.actedAt = -1; s.cards.clear(); s.last = "";
            }
            for (int i = 0; i < playing.size() * 2; i++)
                seats.get(playing.get((i + 1) % playing.size())).cards.add(deck.removeLast());
            int sb = playing.size() == 2 ? dealer : playing.get(1);
            int bb = playing.get(playing.size() == 2 ? 1 : 2);
            post(sb, blind / 2, "МБ");
            post(bb, blind, "ББ");
            advance(bb, now);
        }
        void post(int i, long chips, String label) {
            Seat s = seats.get(i);
            s.pay(Math.min(chips, s.stack));
            s.last = label + " " + s.bet;
            s.actions.add(STREETS.get(street) + " · " + s.last);
            log.add(s.name + " · " + s.last);
        }
        long minimum() { return price == 0 ? blind : price + increment; }
        boolean mayRaise(Seat s) {
            return (s.actedAt < 0 || price - s.actedAt >= increment)
                    && seats.stream().anyMatch(a -> a != s && a.canAct());
        }
        long call(Seat s) { return Math.min(s.stack, Math.max(0, price - s.bet)); }
        void act(UUID player, Action action, long amount, long now) {
            if (!live || !seats.get(turn).id.equals(player)) throw new IllegalStateException("Сейчас ход другого игрока");
            Seat s = seats.get(turn);
            long due = call(s);
            if (action == Action.ALL_IN) {
                amount = s.bet + s.stack;
                action = amount <= price ? Action.CALL : Action.RAISE;
            }
            switch (action) {
                case FOLD -> { s.folded = true; s.last = "Пас"; }
                case CHECK -> {
                    if (due != 0) throw new IllegalArgumentException("Нужно уравнять ставку");
                    s.last = "Чек";
                }
                case CALL -> {
                    if (due == 0) throw new IllegalArgumentException("Ставки нет");
                    s.pay(due); s.last = "Колл " + due;
                }
                case RAISE -> {
                    long max = s.bet + s.stack;
                    if (!mayRaise(s) || amount <= price || amount > max || (amount < minimum() && amount != max))
                        throw new IllegalArgumentException("Недопустимый размер повышения");
                    increment = Math.max(increment, amount - price);
                    s.pay(amount - s.bet);
                    s.last = (price == 0 ? "Ставка " : "Рейз до ") + amount;
                    price = amount;
                }
                default -> throw new IllegalArgumentException("Неизвестный ход");
            }
            if (s.stack == 0) s.last = "Ва-банк " + s.bet;
            s.actions.add(STREETS.get(street) + " · " + s.last);
            log.add(s.name + " · " + s.last);
            s.actedAt = price;
            s.bank = (int) Math.max(0, Math.min(s.bank, (deadline - now) / 1000));
            advance(turn, now);
        }
        void advance(int after, long now) {
            while (true) {
                if (seats.stream().filter(Seat::inPlay).count() == 1) { settle(); return; }
                long active = seats.stream().filter(Seat::canAct).count();
                for (int j = 1; j <= seats.size(); j++) {
                    int i = (after + j) % seats.size();
                    Seat s = seats.get(i);
                    if (s.canAct() && (s.bet < price || (s.actedAt < 0 && active > 1))) {
                        turn = i;
                        deadline = now + (s.leaving ? 0 : (seconds + s.bank) * 1000L);
                        return;
                    }
                }
                if (street == 3) { settle(); return; }
                street++;
                log.add(STREETS.get(street));
                deck.removeLast();
                for (int i = 0; i < (street == 1 ? 3 : 1); i++) board.add(deck.removeLast());
                price = 0; increment = blind; after = dealer;
                for (Seat s : seats) {
                    s.bet = 0; s.actedAt = -1;
                    if (s.canAct()) s.last = "";
                }
            }
        }
        void timeout(long now) {
            if (!live || now < deadline) return;
            Seat s = seats.get(turn);
            act(s.id, s.leaving && call(s) == 0 ? Action.CHECK : Action.FOLD, 0, now);
        }
        int value(Seat s) {
            var cards = new ArrayList<>(board);
            cards.addAll(s.cards);
            return best(cards);
        }
        void settle() {
            live = false; turn = -1; deadline = 0; deck.clear();
            showdown = seats.stream().filter(Seat::inPlay).count() > 1;
            // Split each contribution layer separately. Odd chips go clockwise after the button.
            long prev = 0;
            var prizes = new LinkedHashMap<Seat, Long>();
            var refunds = new LinkedHashMap<Seat, Long>();
            for (long level : seats.stream().mapToLong(s -> s.paid).distinct().sorted().toArray()) {
                if (level == 0) continue;
                var payers = seats.stream().filter(s -> s.paid >= level).toList();
                long pot = (level - prev) * payers.size();
                prev = level;
                if (payers.size() == 1) {
                    Seat s = payers.getFirst();
                    s.won += pot;
                    refunds.merge(s, pot, Long::sum);
                    continue;
                }
                var winners = new ArrayList<Seat>();
                int top = -1;
                for (int i = 1; i <= seats.size(); i++) {
                    Seat s = seats.get((dealer + i) % seats.size());
                    if (!s.inPlay() || s.paid < level) continue;
                    int v = showdown ? value(s) : 0;
                    if (v > top) { winners.clear(); top = v; }
                    if (v == top) winners.add(s);
                }
                if (winners.isEmpty()) throw new IllegalStateException("Не определён победитель");
                for (int i = 0; i < winners.size(); i++) {
                    long share = pot / winners.size() + (i < pot % winners.size() ? 1 : 0);
                    prizes.merge(winners.get(i), share, Long::sum);
                }
            }
            // Retain public results when a winner leaves before opponents receive the final state.
            for (var entry : prizes.entrySet()) {
                Seat s = entry.getKey();
                s.won += entry.getValue();
                s.awardIndex = awards.size();
                awards.add(new Award(s.name, entry.getValue(), showdown ? List.copyOf(s.cards) : List.of(),
                        showdown ? combination(board, s.cards) : null));
            }
            for (Seat s : seats) {
                s.stack += s.won;
                long prize = prizes.getOrDefault(s, 0L);
                long refund = refunds.getOrDefault(s, 0L);
                if (prize > 0) log.add(s.name + " · Получено " + prize);
                if (refund > 0) log.add(s.name + " · Возврат " + refund);
            }
            if (seats.stream().filter(Seat::dealt).mapToLong(s -> s.stack - s.start).sum() != 0)
                throw new IllegalStateException("Нарушен баланс банка");
        }
    }
}
