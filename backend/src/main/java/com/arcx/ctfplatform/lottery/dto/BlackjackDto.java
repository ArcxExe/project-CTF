package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.service.BlackjackEngine.Action;
import com.arcx.ctfplatform.lottery.service.BlackjackEngine.Outcome;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class BlackjackDto {
    private BlackjackDto() {}

    public record Settings(@NotNull Boolean enabled, @NotNull @Min(0) @Max(100) Integer dealerEdge,
                           @NotNull Map<LotteryStakeSource, Limit> limits) {}
    public record Deal(@NotNull LotteryStakeSource source, Integer slot,
                       @NotNull @Positive @Digits(integer = 6, fraction = 2) BigDecimal stake,
                       UUID previousRoundId, boolean expectedDealerAlwaysWins) {}
    public record Move(@NotNull UUID id, @NotNull @PositiveOrZero Integer version, @NotNull Action action) {}
    public record PlayerHand(List<Integer> cards, int total, BigDecimal stake, Outcome outcome) {}
    public record Round(UUID id, int version, LotteryStakeSource source, Integer slot, BigDecimal stake,
                        List<Integer> dealer, int dealerTotal, List<PlayerHand> hands, int turn,
                        List<Action> actions, Instant createdAt, Instant deadline, BigDecimal delta,
                        BigDecimal remaining, List<LotteryAllocation> transfers) {}
    public record Transfer(@NotNull UUID id, @NotNull @PositiveOrZero Integer version,
                           @NotNull LotteryStakeSource source, Integer slot) {}
    public record Target(LotteryStakeSource source, Integer slot, BigDecimal amount) {}
    public record Overflow(UUID id, int version, LotteryStakeSource source, Integer slot,
                           BigDecimal remaining, List<Target> targets) {}
    public record State(boolean enabled, Map<LotteryStakeSource, Limit> limits, StudentLotteryBalancesDto balances,
                        boolean pendingSpin, boolean dealerAlwaysWins, Round current, UUID lastRoundId, List<Round> history,
                        Overflow overflow) {}
    public record Entry(String student, int dealerEdge, Boolean predetermined, Round round, UUID studentId) {}
    public record AdminState(Settings settings, List<Entry> history, AdminHistory historyInfo) {}
}
