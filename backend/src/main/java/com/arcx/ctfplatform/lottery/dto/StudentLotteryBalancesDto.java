package com.arcx.ctfplatform.lottery.dto;

import java.util.List;

public record StudentLotteryBalancesDto(
        int ctf,
        List<LabBalanceDto> labs,
        List<KtBalanceDto> kts,
        Integer examScore
) {
    public record LabBalanceDto(
            int slot,
            String label,
            double current,
            double max,
            boolean accepted
    ) {
    }

    public record KtBalanceDto(
            int slot,
            String label,
            double current,
            double max,
            boolean selectableForAdd
    ) {
    }
}
