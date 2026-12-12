package com.arcx.ctfplatform.lottery.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record AdminLotteryUpdateRequest(
        boolean enabled,
        @NotBlank(message = "Название колеса обязательно")
        @Size(max = 200, message = "Название колеса не должно превышать 200 символов")
        String title,
        @Size(max = 2000, message = "Описание не должно превышать 2000 символов")
        String description,
        boolean acceptCtf,
        @NotNull(message = "Минимальная ставка CTF обязательна")
        @Min(value = 1, message = "Минимальная ставка CTF должна быть не менее 1")
        @Max(value = 100000, message = "Минимальная ставка CTF слишком велика")
        Integer minBetCtf,
        boolean acceptLab,
        @NotNull(message = "Минимальная ставка ЛР обязательна")
        @DecimalMin(value = "0.01", message = "Минимальная ставка ЛР должна быть больше 0")
        @DecimalMax(value = "143.0", message = "Минимальная ставка ЛР не может превышать 143")
        Double minBetLab,
        boolean acceptKt,
        @NotNull(message = "Минимальная ставка КТ обязательна")
        @DecimalMin(value = "0.01", message = "Минимальная ставка КТ должна быть больше 0")
        @DecimalMax(value = "100.0", message = "Минимальная ставка КТ не может превышать 100")
        Double minBetKt,
        @NotNull(message = "Список наград обязателен")
        @Valid
        List<LotteryRewardInputDto> rewards
) {
}
