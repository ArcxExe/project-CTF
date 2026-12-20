package com.arcx.ctfplatform.lottery.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Random;
import java.util.Set;

public final class RouletteEngine {
    private RouletteEngine() {}

    public enum BetType {
        STRAIGHT,
        DOZEN_1,
        DOZEN_2,
        DOZEN_3,
        COLUMN_1,
        COLUMN_2,
        COLUMN_3,
        RED,
        BLACK,
        EVEN,
        ODD,
        LOW,
        HIGH
    }

    public enum Color { RED, BLACK, GREEN }

    public record Pocket(String code) {
        public static Pocket of(String code) {
            if (code == null || code.isBlank()) throw new IllegalArgumentException("Пустой карман");
            return new Pocket(code.equals("00") ? "00" : String.valueOf(Integer.parseInt(code.trim())));
        }

        public boolean isGreen() {
            return "0".equals(code) || "00".equals(code);
        }

        public int number() {
            if (isGreen()) throw new IllegalArgumentException("Зеро не число");
            return Integer.parseInt(code);
        }
    }

    public record BetLine(BetType type, Pocket straight, BigDecimal stake) {
        public BetLine {
            if (stake == null || stake.signum() <= 0) throw new IllegalArgumentException("Ставка должна быть положительной");
            if (type == BetType.STRAIGHT && straight == null) throw new IllegalArgumentException("Для STRAIGHT нужен карман");
            if (type != BetType.STRAIGHT && straight != null) throw new IllegalArgumentException("straight только для STRAIGHT");
        }
    }

    public record ResolvedLine(BetType type, Pocket straight, BigDecimal stake, boolean won, BigDecimal delta) {}

    public record SpinOutcome(Pocket pocket, boolean rigged, List<ResolvedLine> lines, BigDecimal totalDelta) {}

  public static final List<Pocket> AMERICAN_WHEEL_ORDER = List.of(
            "0", "28", "9", "26", "30", "11", "7", "20", "32", "17", "5", "22", "34", "15", "3", "24", "36", "13", "1",
            "00", "27", "10", "25", "29", "12", "8", "19", "31", "18", "6", "21", "33", "16", "4", "23", "35", "14", "2")
            .stream().map(Pocket::of).toList();

    private static final Set<Integer> RED_NUMBERS = Set.of(
            1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36);

    private static final List<Pocket> ALL_POCKETS =
            AMERICAN_WHEEL_ORDER.stream().distinct().toList();

    public static List<Pocket> allPockets() {
        return ALL_POCKETS;
    }

    public static Color color(Pocket pocket) {
        if (pocket.isGreen()) return Color.GREEN;
        return RED_NUMBERS.contains(pocket.number()) ? Color.RED : Color.BLACK;
    }

    public static SpinOutcome spin(Random random, int houseEdge, List<BetLine> bets) {
        if (bets.isEmpty()) throw new IllegalArgumentException("Нужна хотя бы одна ставка");
        if (bets.size() > 20) throw new IllegalArgumentException("Не более 20 ставок за спин");
        int edge = Math.clamp(houseEdge, 0, 100);
        boolean riggedAttempt = edge > 0 && random.nextInt(100) < edge;
        Pocket pocket;
        boolean rigged;
        if (riggedAttempt) {
            List<Pocket> losing = ALL_POCKETS.stream()
                    .filter(p -> totalDelta(bets, p).signum() <= 0)
                    .toList();
            if (losing.isEmpty()) {
                pocket = fairPocket(random);
                rigged = false;
            } else {
                pocket = losing.get(random.nextInt(losing.size()));
                rigged = true;
            }
        } else {
            pocket = fairPocket(random);
            rigged = false;
        }
        List<ResolvedLine> lines = resolveAll(bets, pocket);
        BigDecimal total = lines.stream().map(ResolvedLine::delta).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new SpinOutcome(pocket, rigged, lines, total);
    }

    public static List<ResolvedLine> resolveAll(List<BetLine> bets, Pocket pocket) {
        return bets.stream().map(b -> resolve(b, pocket)).toList();
    }

    static ResolvedLine resolve(BetLine bet, Pocket pocket) {
        boolean won = covers(bet, pocket);
        BigDecimal delta = won ? profit(bet.type(), bet.stake()) : bet.stake().negate();
        return new ResolvedLine(bet.type(), bet.straight(), bet.stake(), won, delta);
    }

    static BigDecimal profit(BetType type, BigDecimal stake) {
        return switch (type) {
            case STRAIGHT -> stake.multiply(BigDecimal.valueOf(35));
            case DOZEN_1, DOZEN_2, DOZEN_3, COLUMN_1, COLUMN_2, COLUMN_3 -> stake.multiply(BigDecimal.valueOf(2));
            case RED, BLACK, EVEN, ODD, LOW, HIGH -> stake;
        };
    }

    static boolean covers(BetLine bet, Pocket pocket) {
        return switch (bet.type()) {
            case STRAIGHT -> bet.straight().code().equals(pocket.code());
            case RED -> color(pocket) == Color.RED;
            case BLACK -> color(pocket) == Color.BLACK;
            case EVEN -> !pocket.isGreen() && pocket.number() % 2 == 0;
            case ODD -> !pocket.isGreen() && pocket.number() % 2 == 1;
            case LOW -> !pocket.isGreen() && pocket.number() <= 18;
            case HIGH -> !pocket.isGreen() && pocket.number() >= 19;
            case DOZEN_1 -> !pocket.isGreen() && pocket.number() <= 12;
            case DOZEN_2 -> !pocket.isGreen() && pocket.number() >= 13 && pocket.number() <= 24;
            case DOZEN_3 -> !pocket.isGreen() && pocket.number() >= 25;
            case COLUMN_1 -> !pocket.isGreen() && column(pocket.number()) == 1;
            case COLUMN_2 -> !pocket.isGreen() && column(pocket.number()) == 2;
            case COLUMN_3 -> !pocket.isGreen() && column(pocket.number()) == 3;
        };
    }

    private static int column(int n) {
        return (n - 1) % 3 + 1;
    }

    private static Pocket fairPocket(Random random) {
        return ALL_POCKETS.get(random.nextInt(ALL_POCKETS.size()));
    }

    private static BigDecimal totalDelta(List<BetLine> bets, Pocket pocket) {
        return resolveAll(bets, pocket).stream().map(ResolvedLine::delta).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** For tests: enumerate outcomes at a fixed rig roll. */
    public static SpinOutcome spinWithRigRoll(Random random, int houseEdge, List<BetLine> bets, int rigRoll0to99) {
        int edge = Math.clamp(houseEdge, 0, 100);
        boolean riggedAttempt = edge > 0 && rigRoll0to99 < edge;
        Pocket pocket;
        boolean rigged;
        if (riggedAttempt) {
            List<Pocket> losing = ALL_POCKETS.stream()
                    .filter(p -> totalDelta(bets, p).signum() <= 0)
                    .toList();
            if (losing.isEmpty()) {
                pocket = fairPocket(random);
                rigged = false;
            } else {
                pocket = losing.get(random.nextInt(losing.size()));
                rigged = true;
            }
        } else {
            pocket = fairPocket(random);
            rigged = false;
        }
        List<ResolvedLine> lines = resolveAll(bets, pocket);
        BigDecimal total = lines.stream().map(ResolvedLine::delta).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new SpinOutcome(pocket, rigged, lines, total);
    }
}