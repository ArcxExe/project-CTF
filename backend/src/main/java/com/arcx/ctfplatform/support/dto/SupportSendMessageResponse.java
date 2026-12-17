package com.arcx.ctfplatform.support.dto;

public record SupportSendMessageResponse(
        SupportChatMessageDto userMessage,
        SupportChatMessageDto assistantMessage,
        int remainingToday,
        int dailyLimit
) {
}
