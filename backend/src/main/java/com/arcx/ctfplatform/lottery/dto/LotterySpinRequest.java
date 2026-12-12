package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

public record LotterySpinRequest(
        @NotNull(message = "Источник ставки обязателен")
        LotteryStakeSource stakeSource,
        Integer stakeSlot,
        @NotNull(message = "Сумма ставки обязательна")
        @DecimalMin(value = "0.01", message = "Сумма ставки должна быть больше 0")
        Double stakeAmount
) {
}
