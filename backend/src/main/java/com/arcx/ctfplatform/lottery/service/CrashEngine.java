package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.lottery.entity.CrashConfig.Rules;
import com.arcx.ctfplatform.lottery.entity.CrashRound;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.random.RandomGenerator;

import static com.arcx.ctfplatform.lottery.entity.CrashRound.Outcome.*;

final class CrashEngine {
    private static final BigDecimal STEP = new BigDecimal("0.01");
    private CrashEngine() {}

    // After launch, P(reach x) = survival ^ log2(x). The first failed hundredth loses ties.
    static BigDecimal sample(Rules rules, RandomGenerator random) {
        if (random.nextInt(100) < rules.launchRisk()) return BigDecimal.ONE;
        // The cap itself can be collected. The very next hundredth is a mandatory crash.
        var ceilingCrash = rules.cap().add(STEP);
        if (rules.survival() == 100) return ceilingCrash;
        double doublings = Math.log1p(-random.nextDouble()) / Math.log(rules.survival() / 100.0);
        double reached = Math.pow(2, doublings);
        if (reached >= rules.cap().doubleValue()) return ceilingCrash;
        return BigDecimal.valueOf((long) Math.floor(reached * 100) + 1, 2);
    }

    private static boolean autoWins(CrashRound r) {
        return r.getAutoAt() != null && (r.getCrashAt() == null || r.getAutoAt().compareTo(r.getCrashAt()) < 0);
    }

    static Instant deadline(CrashRound r) {
        var at = autoWins(r) ? r.getAutoAt() : r.getCrashAt();
        if (at == null) at = r.getRules().cap(); // Legacy flight.
        // At high multipliers two successive hundredths can fall within a single millisecond.
        double micros = Math.log(at.doubleValue()) / Math.log(2) * r.getRules().seconds() * 1_000_000;
        return r.getCreatedAt().plus((long) Math.ceil(micros), ChronoUnit.MICROS);
    }

    static void finish(CrashRound r, Instant now) {
        if (now.isBefore(r.getDeadline())) {
            long elapsed = Math.max(0, ChronoUnit.MICROS.between(r.getCreatedAt(), now));
            double x = Math.pow(2, elapsed / (1_000_000.0 * r.getRules().seconds()));
            var multiplier = BigDecimal.valueOf(x).setScale(2, RoundingMode.DOWN);
            // Pre-V50 flights had no minimum. A rejected request must not settle the flight.
            var minimum = r.getRules().minCashout();
            if (minimum != null && multiplier.compareTo(minimum) < 0)
                throw new IllegalStateException("Вывод доступен с " + minimum + "×");
            r.setOutcome(MANUAL);
            r.setMultiplier(multiplier);
            r.setFinishedAt(now);
        } else {
            if (autoWins(r)) {
                r.setOutcome(AUTO);
                r.setMultiplier(r.getAutoAt());
            } else if (r.getCrashAt() == null) {
                // Only flights already launched under the old rules can have a null crash point.
                r.setOutcome(CAP);
                r.setMultiplier(r.getRules().cap());
            } else {
                r.setOutcome(CRASH);
                r.setMultiplier(r.getCrashAt());
            }
            r.setFinishedAt(r.getDeadline());
        }
    }
}
