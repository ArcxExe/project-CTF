package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.service.RouletteEngine.BetType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class RouletteDto {
    private RouletteDto() {}

    public record Access(boolean enabled, boolean pending) {}

    public record Settings(@NotNull Boolean enabled, @NotNull @Min(0) @Max(100) Integer houseEdge,
                           @NotNull Map<LotteryStakeSource, Limit> limits) {}

    public record BetRequest(@NotNull BetType type, String pocket,
                             @NotNull @Positive @Digits(integer = 6, fraction = 0) BigDecimal stake) {}

    public record SpinRequest(@NotNull LotteryStakeSource source, Integer slot,
                              @NotEmpty @Size(max = 20) List<@Valid BetRequest> bets,
                              @NotNull @Min(0) @Max(100) Integer expectedHouseEdge) {}

    public record BetResult(BetType type, String pocket, BigDecimal stake, boolean won, BigDecimal delta) {}

    public record SpinView(UUID id, LotteryStakeSource source, Integer slot, BigDecimal totalStake,
                           String pocket, List<BetResult> bets, BigDecimal totalDelta, Instant createdAt,
                           BigDecimal remaining, List<LotteryAllocation> transfers) {}

    public record State(boolean enabled, Map<LotteryStakeSource, Limit> limits, StudentLotteryBalancesDto balances,
                        boolean pendingSpin, int houseEdge, List<SpinView> history, BlackjackDto.Overflow overflow) {}

    public record Entry(String student, int houseEdge, boolean rigged, SpinView spin, UUID studentId) {}

    public record AdminState(Settings settings, List<Entry> history, AdminHistory historyInfo) {}
}
