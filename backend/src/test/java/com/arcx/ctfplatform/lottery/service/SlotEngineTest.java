package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.entity.SlotConfig.*;
import org.junit.jupiter.api.Test;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;

class SlotEngineTest {
    private Rules rules(int chance, Bonus only) {
        var weights = new EnumMap<Symbol,Integer>(Symbol.class);
        for (var symbol : Symbol.values()) weights.put(symbol, 1);
        var rates = new EnumMap<Bonus,Integer>(Bonus.class);
        for (var b : Bonus.values()) rates.put(b, b == only ? 10000 : 0);
        return new Rules(true, chance, weights, List.of(1,1,1), Map.of(), rates, SlotEngine.DEFAULTS);
    }

    @Test void maxMultiplierOnlyCountsReachableAwards() {
        assertThat(SlotEngine.maxMultiplier(rules(0, null))).isZero();
        assertThat(SlotEngine.maxMultiplier(rules(100, Bonus.FRUITS))).isEqualTo(5);
        assertThat(SlotEngine.maxMultiplier(rules(100, null))).isEqualTo(50);
        assertThat(SlotEngine.maxMultiplier(SlotEngine.DEFAULT_RULES)).isEqualTo(100);
    }

    @Test void customPayoutAndIndividualWeightAreUsedTogether() {
        var r = rules(100, null);
        var factors = new EnumMap<Symbol,List<Integer>>(Symbol.class);
        for (var s : Symbol.values()) factors.put(s, List.of(0,0,0));
        factors.put(Symbol.LEMON, List.of(0,150,0));
        var payouts = new EnumMap<>(r.table().payouts());
        payouts.put(Symbol.LEMON, List.of(2,67,8));
        var table = new Paytable(payouts, r.table().bonuses(), factors, r.table().levels(), r.table().lines());
        var custom = new Rules(true,100,r.symbols(),r.lengths(),r.limits(),r.bonusRates(),table);
        SlotEngine.validate(custom);
        assertThat(SlotEngine.maxMultiplier(custom)).isEqualTo(67);
        var random = new Random(99);
        for (int i = 0; i < 300; i++) {
            var draw = SlotEngine.spin(custom, random);
            assertThat(draw.multiplier()).isEqualTo(67);
            assertThat(draw.matched()).isEqualTo(4);
            assertThat(draw.bonus()).isNull();
        }
        factors.put(Symbol.LEMON, List.of(0,0,0));
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> SlotEngine.validate(custom))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test void bonusAwardsMatchVisibleCells() {
        var random = new Random(99);
        for (var b : Bonus.values()) {
            var settings = rules(100, b);
            for (int i = 0; i < 500; i++) {
                var draw = SlotEngine.spin(settings, random);
                assertThat(draw.bonus()).isEqualTo(b);
                assertThat(draw.line()).isNull();
                assertThat(draw.multiplier()).isEqualTo(b.multiplier);
                var lit = draw.highlights().stream().map(draw.cells()::get).toList();
                assertThat(lit).hasSize(draw.matched());
                switch (b) {
                    case FRUITS -> assertThat(lit).hasSize(15).doesNotContain(Symbol.STAR, Symbol.SEVEN);
                    case BASKET -> {
                        assertThat(lit).hasSizeGreaterThanOrEqualTo(8).doesNotContain(Symbol.STAR, Symbol.SEVEN);
                        assertThat(lit.stream().distinct()).hasSize(1);
                    }
                    case STARS -> assertThat(lit).hasSizeGreaterThanOrEqualTo(5).containsOnly(Symbol.STAR);
                    case ORCHARD -> assertThat(lit).hasSize(15).containsOnly(lit.getFirst()).doesNotContain(Symbol.STAR, Symbol.SEVEN);
                    case SEVENS -> assertThat(lit).hasSize(15).containsOnly(Symbol.SEVEN);
                }
            }
        }
    }

    @Test void overlappingWinsPayOnlyTheHighestMultiplier() {
        var allStars = SlotEngine.evaluate(Collections.nCopies(15, Symbol.STAR), SlotEngine.DEFAULTS);
        assertThat(allStars.multiplier()).isEqualTo(30);
        assertThat(allStars.bonus()).isNull();
        var allCherries = SlotEngine.evaluate(Collections.nCopies(15, Symbol.CHERRY), SlotEngine.DEFAULTS);
        assertThat(allCherries.multiplier()).isEqualTo(40);
        assertThat(allCherries.bonus()).isEqualTo(Bonus.ORCHARD);
        var tie = new ArrayList<>(Collections.nCopies(15, Symbol.CHERRY));
        for (int i : List.of(0,3,6,9,12)) tie.set(i, Symbol.LEMON);
        assertThat(SlotEngine.evaluate(tie, SlotEngine.DEFAULTS).bonus()).isEqualTo(Bonus.BASKET);
    }

    private Rules withPaths(Rules r, List<String> paths) {
        var t = r.table();
        return new Rules(true, r.winChance(), r.symbols(), r.lengths(), r.limits(), r.bonusRates(),
                new Paytable(t.payouts(), t.bonuses(), t.factors(), t.levels(), paths));
    }

    @Test void rejectsInvalidAndDuplicatePaths() {
        for (var paths : List.of(List.<String>of(), List.of("00000","00000"), List.of("12301"),
                List.of("0102"), List.of("01021x"), List.of("0121 "))) {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> SlotEngine.validate(withPaths(rules(100,null), paths)))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test void historicalWinsUseOriginalOrderWhenTheStoredSpinHasNoCellList() {
        var old = new com.arcx.ctfplatform.lottery.entity.SlotRound.Draw(
                Collections.nCopies(15,Symbol.LEMON),19,4,4,null,null);
        assertThat(SlotEngine.withHighlights(old, SlotEngine.LINES).highlights()).containsExactly(0,5,6,11);
    }

    @Test void evenAll243PathsPreserveSelectedLengthBonusesAndLosses() {
        var paths = java.util.stream.IntStream.range(0,243)
                .mapToObj(i -> Integer.toString(243 + i,3).substring(1)).toList();
        var random = new Random(44);
        for (var bonus : Bonus.values()) {
            var r = withPaths(rules(100,bonus), paths);
            for (int i=0; i<100; i++) assertThat(SlotEngine.spin(r,random).bonus()).isEqualTo(bonus);
        }
        var loss = withPaths(rules(0,null), paths);
        for (int i=0; i<200; i++) assertThat(SlotEngine.spin(loss,random).multiplier()).isZero();
        for (int length=3; length<=5; length++) {
            var r = withPaths(rules(100,null), paths);
            var factors = new EnumMap<Symbol,List<Integer>>(Symbol.class);
            for (var s : Symbol.values()) factors.put(s, List.of(0,0,0));
            var weights = new ArrayList<>(List.of(0,0,0));
            weights.set(length-3,100);
            factors.put(Symbol.LEMON, weights);
            var payouts = new EnumMap<>(r.table().payouts());
            payouts.put(Symbol.LEMON, List.of(12,7,3));
            var table = new Paytable(payouts,r.table().bonuses(),factors,r.table().levels(),paths);
            var custom = new Rules(true,100,r.symbols(),r.lengths(),r.limits(),r.bonusRates(),table);
            SlotEngine.validate(custom);
            for (int i=0; i<200; i++) {
                var draw = SlotEngine.spin(custom, random);
                assertThat(draw.matched()).isEqualTo(length);
                assertThat(draw.multiplier()).isEqualTo(SlotEngine.maxMultiplier(custom));
                assertThat(draw.highlights()).hasSize(length);
                for (var idx : draw.highlights()) assertThat(draw.cells().get(idx)).isEqualTo(Symbol.LEMON);
            }
        }
    }

    @Test void visibleLinesAlwaysMatchPayment() {
        var random = new Random(42);
        var seen = new HashSet<Integer>();
        for (int chance : List.of(0, 100)) {
            var rules = rules(chance, null);
            for (int spin = 0; spin < 5000; spin++) {
                var draw = SlotEngine.spin(rules, random);
                assertThat(draw.bonus()).isNull();
                assertThat(Collections.frequency(draw.cells(), Symbol.STAR) >= 5 && draw.multiplier() < 10).isFalse();
                if (draw.multiplier() <= 5) assertThat(draw.cells()).containsAnyOf(Symbol.STAR, Symbol.SEVEN);
                var cells = draw.cells();
                int wins = 0;
                for (int i = 0; i < SlotEngine.LINES.size(); i++) {
                    String line = SlotEngine.LINES.get(i);
                    var first = cells.get(line.charAt(0) - '0');
                    int length = 1;
                    while (length < 5 && cells.get(length * 3 + line.charAt(length) - '0') == first) length++;
                    if (length < 3) continue;
                    wins++;
                    seen.add(i);
                    assertThat(draw.line()).isEqualTo(i);
                    assertThat(draw.matched()).isEqualTo(length);
                    assertThat(draw.multiplier()).isEqualTo(first.payouts.get(length - 3));
                }
                assertThat(wins).isEqualTo(chance / 100);
                if (wins == 0) {
                    assertThat(draw.line()).isNull();
                    assertThat(draw.multiplier()).isZero();
                }
            }
        }
        assertThat(seen).hasSize(20);
    }
}
