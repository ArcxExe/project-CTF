package com.arcx.ctfplatform.modifiers.dto;

import java.util.UUID;

public record StudentCtfBalanceResponse(
        UUID studentId,
        UUID competitionId,
        int actualBalance,
        int displayedBalance,
        int adjustmentsSum,
        boolean disqualified
) {
}
