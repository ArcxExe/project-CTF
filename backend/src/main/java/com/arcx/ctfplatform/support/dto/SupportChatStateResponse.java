package com.arcx.ctfplatform.support.dto;

import java.util.List;

public record SupportChatStateResponse(
        boolean enabled,
        boolean configured,
        List<SupportChatMessageDto> messages,
        int remainingToday,
        int dailyLimit,
        int maxMessageLength
) {
}
