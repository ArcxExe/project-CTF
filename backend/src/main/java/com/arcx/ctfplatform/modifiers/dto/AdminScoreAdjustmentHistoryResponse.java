package com.arcx.ctfplatform.modifiers.dto;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import java.util.List;

public record AdminScoreAdjustmentHistoryResponse(
        List<ScoreAdjustmentResponse> items,
        AdminHistory historyInfo
) {
}
