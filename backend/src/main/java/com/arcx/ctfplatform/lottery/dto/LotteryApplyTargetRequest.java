package com.arcx.ctfplatform.lottery.dto;

import jakarta.validation.constraints.NotNull;

public record LotteryApplyTargetRequest(
        @NotNull(message = "Необходимо выбрать слот (ЛР или КТ)")
        Integer targetSlot
) {
}
