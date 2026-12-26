package com.arcx.ctfplatform.notifications.dto;

import java.util.List;

public record NotificationPageResponse(
        List<NotificationDto> items,
        long unreadCount,
        long totalElements,
        int totalPages,
        int page
) {
}
