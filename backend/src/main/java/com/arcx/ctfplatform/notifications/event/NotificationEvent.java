package com.arcx.ctfplatform.notifications.event;

import com.arcx.ctfplatform.notifications.entity.NotificationType;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

public record NotificationEvent(
        Collection<UUID> userIds,
        NotificationType type,
        String title,
        String body,
        String link
) {
    public static NotificationEvent forUser(
            UUID userId,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        return new NotificationEvent(
                userId != null ? List.of(userId) : Collections.emptyList(),
                type,
                title,
                body,
                link
        );
    }

    public static NotificationEvent forUsers(
            Collection<UUID> userIds,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        return new NotificationEvent(
                userIds != null ? userIds : Collections.emptyList(),
                type,
                title,
                body,
                link
        );
    }
}
