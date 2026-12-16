package com.arcx.ctfplatform.lottery.entity;

public record LotteryAllocation(
        int slot,
        double delta,
        double previousValue,
        double newValue
) {
}
