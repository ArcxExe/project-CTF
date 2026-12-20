package com.arcx.ctfplatform.lottery.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Random;

import static com.arcx.ctfplatform.lottery.service.RouletteEngine.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RouletteEngineTest {
    private static final BigDecimal TEN = BigDecimal.TEN;

    private static BetLine straight(String pocket, BigDecimal stake) {
        return new BetLine(BetType.STRAIGHT, Pocket.of(pocket), stake);
    }

  private static BetLine outside(BetType type, BigDecimal stake) {
        return new BetLine(type, null, stake);
    }

    @Test
    void colorsAndWheelSize() {
        assertThat(allPockets()).hasSize(38);
        assertThat(color(Pocket.of("0"))).isEqualTo(Color.GREEN);
        assertThat(color(Pocket.of("7"))).isEqualTo(Color.RED);
        assertThat(color(Pocket.of("2"))).isEqualTo(Color.BLACK);
    }

    @Test
    void evenMoneyAndStraightPayouts() {
        Pocket seven = Pocket.of("7");
        assertThat(resolve(outside(BetType.RED, TEN), seven).delta()).isEqualByComparingTo(TEN);
        assertThat(resolve(outside(BetType.BLACK, TEN), seven).delta()).isEqualByComparingTo("-10");
        assertThat(resolve(outside(BetType.EVEN, TEN), seven).delta()).isEqualByComparingTo("-10");
        assertThat(resolve(outside(BetType.EVEN, TEN), Pocket.of("0")).delta()).isEqualByComparingTo("-10");
        assertThat(resolve(straight("00", TEN), Pocket.of("00")).delta()).isEqualByComparingTo("350");
        assertThat(resolve(straight("7", TEN), seven).delta()).isEqualByComparingTo("350");
    }

    @Test
    void dozensAndColumns() {
        assertThat(resolve(outside(BetType.DOZEN_1, TEN), Pocket.of("12")).delta()).isEqualByComparingTo("20");
        assertThat(resolve(outside(BetType.DOZEN_2, TEN), Pocket.of("12")).delta()).isEqualByComparingTo("-10");
        assertThat(resolve(outside(BetType.COLUMN_3, TEN), Pocket.of("9")).delta()).isEqualByComparingTo("20");
    }

    @Test
    void riggedSingleRedBetNeverWinsAt100Edge() {
        List<BetLine> bets = List.of(outside(BetType.RED, TEN));
        for (int i = 0; i < 50; i++) {
            SpinOutcome o = spinWithRigRoll(new Random(i), 100, bets, 0);
            assertThat(o.rigged()).isTrue();
            assertThat(o.totalDelta().signum()).isLessThanOrEqualTo(0);
        }
    }

    @Test
    void riggedRollCountMatchesHouseEdge() {
        List<BetLine> bets = List.of(outside(BetType.RED, TEN));
        for (int edge = 0; edge <= 100; edge++) {
            int rigged = 0;
            for (int roll = 0; roll < 100; roll++) {
                SpinOutcome o = spinWithRigRoll(new Random(roll + edge), edge, bets, roll);
                if (o.rigged()) rigged++;
            }
            assertThat(rigged).isEqualTo(edge);
        }
    }

    @Test
    void multiBetTotalDeltaIsSumOfLines() {
        List<BetLine> bets = List.of(outside(BetType.BLACK, TEN), outside(BetType.EVEN, TEN));
        BigDecimal sum = resolveAll(bets, Pocket.of("8")).stream()
                .map(ResolvedLine::delta)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(sum).isEqualByComparingTo("20");
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> new BetLine(BetType.RED, Pocket.of("1"), TEN))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> spin(new Random(1), 0, List.of()))
                .isInstanceOf(IllegalArgumentException.class);
    }
}