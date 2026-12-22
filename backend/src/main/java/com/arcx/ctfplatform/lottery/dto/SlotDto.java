package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.entity.SlotConfig.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public final class SlotDto {
    private SlotDto() {}

    public record Settings(@NotNull Integer version, @NotNull @Valid Rules rules) {}
    public record Spin(@NotNull LotteryStakeSource source, Integer slot,
                       @NotNull @Positive @Digits(integer=6, fraction=2) BigDecimal stake,
                       UUID previousRoundId, @NotNull Integer revision) {}
    public record Result(UUID id, UUID studentId, Instant createdAt, LotteryStakeSource source, Integer slot,
                         BigDecimal stake, SlotRound.Draw draw, BigDecimal delta, BigDecimal remaining,
                         BigDecimal ctfCarry, List<LotteryAllocation> transfers) {}
    public record State(boolean enabled, int revision, Map<LotteryStakeSource, BlackjackConfig.Limit> limits,
                        Map<Symbol,List<Integer>> payouts, Map<Bonus,Integer> bonuses, Levels levels,
                        List<String> lines, StudentLotteryBalancesDto balances,
                        String blocked, UUID lastRoundId, BigDecimal ctfCarry, List<Result> history,
                        BlackjackDto.Overflow overflow) {}
    public enum Order { STAKE_ASC, STAKE_DESC, DELTA_ASC, DELTA_DESC }
    public enum Outcome { WIN, LOSS }
    public record AdminState(Settings settings, Rules defaults,
                             List<Result> history, AdminHistory historyInfo) {}
}
