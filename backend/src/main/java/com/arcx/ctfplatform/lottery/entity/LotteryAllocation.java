package com.arcx.ctfplatform.lottery.entity;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record LotteryAllocation(
        LotteryStakeSource source,
        Integer slot,
        double delta,
        double previousValue,
        double newValue
) {
    public LotteryAllocation(int slot, double delta, double previousValue, double newValue) {
        this(null, slot, delta, previousValue, newValue);
    }
}
