package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.entity.CrashConfig.Rules;
import com.arcx.ctfplatform.lottery.entity.CrashRound.Outcome;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class CrashDto {
    private CrashDto() {}

    public record Settings(@NotNull Integer version, @NotNull @Valid Rules rules) {}
    public record Launch(@NotNull LotteryStakeSource source, Integer slot,
                         @NotNull @Positive @Digits(integer=6, fraction=2) BigDecimal stake,
                         @DecimalMin("1.01") @Digits(integer=4, fraction=2) BigDecimal autoAt,
                         UUID previousRoundId, @NotNull Integer revision) {}
    public record Cashout(@NotNull UUID id) {}
    public record Flight(UUID id, LotteryStakeSource source, Integer slot, BigDecimal stake,
                         BigDecimal autoAt, Instant createdAt, int seconds, BigDecimal cap) {}
    public record Result(UUID studentId, Flight flight, Outcome outcome, BigDecimal multiplier,
                         BigDecimal delta, BigDecimal remaining, List<LotteryAllocation> transfers,
                         BigDecimal ctfCarry,
                         @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                         BigDecimal crashAt) {}
    public record Quota(int used, Instant availableAt) {}
    public record State(Settings settings, StudentLotteryBalancesDto balances, String blocked,
                        Flight current, List<Result> history, BlackjackDto.Overflow overflow, long serverTime, Quota quota) {}
    public record Pulse(long serverTime, boolean ended) {}
    public enum Order { STAKE_DESC, STAKE_ASC, MULTIPLIER_DESC, MULTIPLIER_ASC, DELTA_DESC, DELTA_ASC }
    public record AdminState(Settings settings, List<Result> history, AdminHistory historyInfo) {}
}
