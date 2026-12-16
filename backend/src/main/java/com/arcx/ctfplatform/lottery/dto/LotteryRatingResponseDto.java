package com.arcx.ctfplatform.lottery.dto;

import java.util.List;
import java.util.UUID;

public record LotteryRatingResponseDto(
        LotteryRatingGameFilter game,
        UUID currentStudentId,
        List<LotteryRatingRowDto> rows
) {
}
