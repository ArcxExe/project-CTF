package com.arcx.ctfplatform.notifications.dto;

import com.arcx.ctfplatform.notifications.entity.Notification;
import com.arcx.ctfplatform.notifications.entity.NotificationType;

import java.time.Instant;
import java.util.UUID;

public record NotificationDto(
        UUID id,
        NotificationType type,
        String title,
        String body,
        String link,
        boolean read,
        Instant createdAt
) {
    public static NotificationDto from(Notification entity) {
        return new NotificationDto(
                entity.getId(),
                entity.getType(),
                entity.getTitle(),
                entity.getBody(),
                entity.getLink(),
                entity.isRead(),
                entity.getCreatedAt()
        );
    }
}
