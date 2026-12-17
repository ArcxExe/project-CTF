package com.arcx.ctfplatform.support.dto;

import com.arcx.ctfplatform.support.entity.AiChatMessage;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;

import java.time.Instant;
import java.util.UUID;

public record SupportChatMessageDto(
        UUID id,
        AiChatRole role,
        String content,
        AiProvider provider,
        String model,
        Instant createdAt
) {
    public static SupportChatMessageDto from(AiChatMessage message) {
        return new SupportChatMessageDto(
                message.getId(),
                message.getRole(),
                message.getContent(),
                message.getProvider(),
                message.getModel(),
                message.getCreatedAt()
        );
    }
}
