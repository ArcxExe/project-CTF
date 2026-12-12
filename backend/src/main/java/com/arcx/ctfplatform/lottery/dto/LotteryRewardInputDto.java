package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record LotteryRewardInputDto(
        UUID id,
        @NotBlank(message = "Название награды обязательно")
        @Size(max = 120, message = "Название награды не должно превышать 120 символов")
        String label,
        @NotNull(message = "Тип награды обязателен")
        LotteryRewardType rewardType,
        @NotNull(message = "Значение награды обязательно")
        @DecimalMin(value = "0.01", message = "Значение награды должно быть больше 0")
        Double rewardValue,
        @NotNull(message = "Вес (шанс) обязателен")
        @DecimalMin(value = "0.01", message = "Вес (шанс) должен быть больше 0")
        Double weight,
        @NotBlank(message = "Цвет сектора обязателен")
        @Pattern(regexp = "^#[0-9a-fA-F]{6}$", message = "Цвет должен быть в формате #RRGGBB")
        String color,
        Integer sortOrder
) {
}
