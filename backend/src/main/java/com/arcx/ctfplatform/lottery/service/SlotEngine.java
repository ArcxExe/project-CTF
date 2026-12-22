package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.entity.SlotConfig.*;
import com.arcx.ctfplatform.lottery.entity.SlotRound.Draw;

import java.math.BigDecimal;
import java.util.*;
import java.util.random.RandomGenerator;
import java.util.stream.IntStream;

final class SlotEngine {
    private SlotEngine() {}

    // Original order is also used to reconstruct winning cells for pre-editor rounds.
    static final List<String> LINES = List.of(
            "11111", "00000", "22222", "01210", "21012", "00100", "22122", "10001", "12221", "01110",
            "21112", "10101", "12121", "01010", "21212", "11011", "11211", "00200", "22022", "02020");
    private static final List<Symbol> SYMBOLS = List.of(Symbol.values());
    private static final List<Symbol> FRUITS = List.of(Symbol.CHERRY, Symbol.LEMON, Symbol.PLUM,
            Symbol.ORANGE, Symbol.GRAPES, Symbol.MELON);
    static final Paytable DEFAULTS;
    static final Rules DEFAULT_RULES;
    static {
        var payouts = new EnumMap<Symbol,List<Integer>>(Symbol.class);
        var bonuses = new EnumMap<Bonus,Integer>(Bonus.class);
        var factors = new EnumMap<Symbol,List<Integer>>(Symbol.class);
        for (var symbol : SYMBOLS) {
            payouts.put(symbol, symbol.payouts);
            factors.put(symbol, List.of(100,100,100));
        }
        for (var bonus : Bonus.values()) bonuses.put(bonus, bonus.multiplier);
        DEFAULTS = new Paytable(Map.copyOf(payouts), Map.copyOf(bonuses), Map.copyOf(factors), new Levels(25,50,100), LINES);
        var academicLimit = new Limit(true, BigDecimal.ONE, BigDecimal.TEN);
        DEFAULT_RULES = new Rules(false, 30,
                Map.of(Symbol.CHERRY, 25, Symbol.LEMON, 20, Symbol.PLUM, 18, Symbol.ORANGE, 14,
                        Symbol.GRAPES, 10, Symbol.MELON, 7, Symbol.STAR, 4, Symbol.SEVEN, 2),
                List.of(85, 12, 3),
                Map.of(LotteryStakeSource.CTF, new Limit(true, BigDecimal.TEN, BigDecimal.valueOf(100)),
                        LotteryStakeSource.LAB, academicLimit, LotteryStakeSource.KT, academicLimit),
                Map.of(Bonus.FRUITS, 100, Bonus.BASKET, 50, Bonus.STARS, 20, Bonus.ORCHARD, 2, Bonus.SEVENS, 1),
                DEFAULTS);
    }

    static void validate(Rules rules) {
        var table = rules.table();
        var paths = table.lines();
        if (paths == null || paths.isEmpty() || paths.size() > 243 ||
                paths.stream().anyMatch(path -> path == null || !path.matches("[012]{5}")))
            throw new IllegalArgumentException("Выберите по одной клетке в каждом из пяти барабанов");
        if (new HashSet<>(paths).size() != paths.size())
            throw new IllegalArgumentException("Линии выплат не должны повторяться");
        var lines = table.payouts();
        var bonuses = table.bonuses();
        if (!lines.keySet().equals(DEFAULTS.payouts().keySet()) || !table.factors().keySet().equals(lines.keySet())
                || !bonuses.keySet().equals(DEFAULTS.bonuses().keySet()))
            throw new IllegalArgumentException("Заполните все комбинации");
        if (table.levels().superWin() >= table.levels().megaWin())
            throw new IllegalArgumentException("Порог Mega Win должен быть выше Super Win");
        if (table.factors().values().stream().flatMap(List::stream).noneMatch(v -> v > 0)
                && rules.bonusRates().values().stream().mapToInt(Integer::intValue).sum() < 10000)
            throw new IllegalArgumentException("Оставьте хотя бы одну линейную комбинацию");
        // A full board also satisfies other patterns. Avoid configurations with unreachable prizes.
        if (bonuses.get(Bonus.SEVENS) < Math.max(11, lines.get(Symbol.SEVEN).get(2)))
            throw new IllegalArgumentException("Джекпот должен быть выше 10× и не меньше выплаты за пять семёрок");
        int orchard = bonuses.get(Bonus.ORCHARD);
        if (orchard < Math.max(bonuses.get(Bonus.FRUITS), bonuses.get(Bonus.BASKET))
                || FRUITS.stream().anyMatch(s -> lines.get(s).get(2) > orchard))
            throw new IllegalArgumentException("Фруктовый сад должен покрывать микс, корзину и пять одинаковых фруктов");
        if (table.factors().get(Symbol.STAR).get(2) > 0 && bonuses.get(Bonus.STARS) >= lines.get(Symbol.STAR).get(2))
            throw new IllegalArgumentException("Пять звёзд на линии должны стоить больше Звездопада");
    }

    // Check capacity before drawing so an oversized win cannot be clipped or rerolled.
    static int maxMultiplier(Rules rules) {
        if (rules.winChance() == 0) return 0;
        int max = 0;
        int lineShare = 10000;
        for (var bonus : Bonus.values()) {
            int rate = rules.bonusRates().get(bonus);
            lineShare -= rate;
            if (rate > 0) max = Math.max(max, rules.table().bonuses().get(bonus));
        }
        if (lineShare > 0) {
            for (var symbol : SYMBOLS) {
                for (int i = 0; i < 3; i++) {
                    if (rules.table().factors().get(symbol).get(i) > 0)
                        max = Math.max(max, rules.table().payouts().get(symbol).get(i));
                }
            }
        }
        return max;
    }

    // A 100% cell factor preserves the former independent symbol and length distribution.
    private static int pickLinePrize(Rules rules, RandomGenerator random) {
        long[] weights = new long[SYMBOLS.size() * 3];
        long total = 0;
        for (var symbol : SYMBOLS) {
            for (int i = 0; i < 3; i++) {
                long weight = (long) rules.symbols().get(symbol) * rules.lengths().get(i) * rules.table().factors().get(symbol).get(i);
                weights[symbol.ordinal() * 3 + i] = weight;
                total += weight;
            }
        }
        long ticket = random.nextLong(total);
        for (int i = 0; i < weights.length; i++) if ((ticket -= weights[i]) < 0) return i;
        throw new IllegalStateException("Некорректные веса комбинаций");
    }

    static Draw spin(Rules rules, RandomGenerator random) {
        boolean win = random.nextInt(100) < rules.winChance();
        if (win) {
            int ticket = random.nextInt(10000);
            for (var bonus : Bonus.values()) {
                ticket -= rules.bonusRates().get(bonus);
                if (ticket < 0) return bonusDraw(bonus, rules.table(), random);
            }
        }
        var paths = rules.table().lines();
        String line = win ? paths.get(random.nextInt(paths.size())) : null;
        int prize = win ? pickLinePrize(rules, random) : -1;
        int length = win ? 3 + prize % 3 : 0;
        var symbol = win ? SYMBOLS.get(prize / 3) : null;
        // Retry only the decoration. Keep the selected outcome, payout and odds unchanged.
        for (int attempt = 0; attempt < 32; attempt++) {
            var draw = evaluate(lineCells(paths, line, length, symbol, random), rules.table());
            if (draw.bonus() == null) return draw;
        }
        // Disjoint first two reels, with at most three copies of each background symbol.
        var other = new ArrayList<>(SYMBOLS);
        other.remove(symbol);
        var cells = new ArrayList<Symbol>(15);
        for (int i = 0; i < 15; i++) cells.add(other.get(i % other.size()));
        for (int col = 0; col < length; col++) cells.set(col * 3 + line.charAt(col) - '0', symbol);
        return evaluate(cells, rules.table());
    }

    private static List<Symbol> lineCells(List<String> paths, String line, int length, Symbol symbol, RandomGenerator random) {
        boolean win = line != null;
        var cells = new ArrayList<Symbol>(15);
        for (int col = 0; col < 5; col++) {
            for (int row = 0; row < 3; row++) {
                boolean onLine = win && line.charAt(col) - '0' == row;
                if (onLine && col < length) {
                    cells.add(symbol);
                    continue;
                }
                var choices = new ArrayList<>(SYMBOLS);
                // A branch sharing the first reels must not lengthen the chosen run.
                if (win && col <= length) choices.remove(symbol);
                if (col == 2) {
                    for (var path : paths) {
                        if (path.charAt(2) - '0' != row) continue;
                        var first = cells.get(path.charAt(0) - '0');
                        if (first == cells.get(3 + path.charAt(1) - '0')) choices.remove(first);
                    }
                }
                cells.add(choices.get(random.nextInt(choices.size())));
            }
        }
        return cells;
    }

    private static Draw bonusDraw(Bonus bonus, Paytable table, RandomGenerator random) {
        var fruit = FRUITS.get(random.nextInt(FRUITS.size()));
        if (bonus == Bonus.SEVENS || bonus == Bonus.ORCHARD)
            return evaluate(Collections.nCopies(15, bonus == Bonus.SEVENS ? Symbol.SEVEN : fruit), table);
        int minimum = switch (bonus) { case BASKET -> 8; case STARS -> 5; default -> 0; };
        var choices = bonus == Bonus.FRUITS ? FRUITS : SYMBOLS;
        var forced = bonus == Bonus.STARS ? Symbol.STAR : fruit;
        for (int attempt = 0; attempt < 32; attempt++) {
            var cells = new ArrayList<Symbol>(15);
            for (int i = 0; i < 15; i++) {
                cells.add(i < minimum ? forced : choices.get(random.nextInt(choices.size())));
                Collections.swap(cells, i, random.nextInt(i + 1));
            }
            var draw = evaluate(cells, table);
            if (draw.bonus() == bonus) return draw;
        }
        var cells = new ArrayList<Symbol>(15);
        for (int i = 0; i < 15; i++) cells.add(i < 15 - minimum ? FRUITS.get(i % FRUITS.size()) : forced);
        if (bonus == Bonus.BASKET) cells.set(0, Symbol.SEVEN);
        return evaluate(cells, table);
    }

    // The displayed grid is the source of truth. Pay the highest award once, preferring bonuses on ties.
    static Draw evaluate(List<Symbol> grid, Paytable table) {
        var cells = List.copyOf(grid);
        Draw best = new Draw(cells, null, 0, 0, null, null);
        // A shared three-cell start is one run. Count its longest continuation once.
        var runs = new LinkedHashMap<String,Draw>();
        for (int i = 0; i < table.lines().size(); i++) {
            String path = table.lines().get(i);
            var symbol = cells.get(path.charAt(0) - '0');
            int n = 1;
            while (n < 5 && cells.get(n * 3 + path.charAt(n) - '0') == symbol) n++;
            if (n < 3) continue;
            String start = path.substring(0,3);
            var previous = runs.get(start);
            if (previous == null || n > previous.matched())
                runs.put(start, new Draw(cells, i, n, table.payouts().get(symbol).get(n - 3), null, null));
        }
        for (var run : runs.values()) if (run.multiplier() > best.multiplier()) best = run;
        best = withHighlights(best, table.lines());
        var counts = new EnumMap<Symbol,Integer>(Symbol.class);
        for (var cell : cells) counts.merge(cell, 1, Integer::sum);
        if (counts.getOrDefault(Symbol.SEVEN, 0) == 15) return award(table, best, Bonus.SEVENS, null);
        if (counts.getOrDefault(Symbol.STAR, 0) >= 5) best = award(table, best, Bonus.STARS, Symbol.STAR);
        if (FRUITS.containsAll(counts.keySet())) best = award(table, best, Bonus.FRUITS, null);
        for (var fruit : FRUITS) {
            int n = counts.getOrDefault(fruit, 0);
            if (n == 15) return award(table, best, Bonus.ORCHARD, null);
            if (n >= 8) best = award(table, best, Bonus.BASKET, fruit);
        }
        return best;
    }

    static Draw withHighlights(Draw draw, List<String> paths) {
        if (draw.line() == null || draw.highlights() != null) return draw;
        String path = paths.get(draw.line());
        var positions = IntStream.range(0, draw.matched()).map(i -> i * 3 + path.charAt(i) - '0').boxed().toList();
        return new Draw(draw.cells(), draw.line(), draw.matched(), draw.multiplier(), null, positions);
    }

    private static Draw award(Paytable table, Draw best, Bonus bonus, Symbol match) {
        int multiplier = table.bonuses().get(bonus);
        if (best.multiplier() > multiplier) return best;
        var positions = IntStream.range(0, 15).filter(i -> match == null || best.cells().get(i) == match).boxed().toList();
        return new Draw(best.cells(), null, positions.size(), multiplier, bonus, positions);
    }
}
