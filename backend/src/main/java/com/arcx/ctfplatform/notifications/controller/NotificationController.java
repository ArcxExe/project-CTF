package com.arcx.ctfplatform.notifications.controller;

import com.arcx.ctfplatform.notifications.dto.MarkAllReadResponse;
import com.arcx.ctfplatform.notifications.dto.NotificationDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPageResponse;
import com.arcx.ctfplatform.notifications.dto.UnreadCountResponse;
import com.arcx.ctfplatform.notifications.service.NotificationService;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public ResponseEntity<NotificationPageResponse> list(
            @AuthenticationPrincipal User currentUser,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        UUID userId = requireUserId(currentUser);
        return ResponseEntity.ok(notificationService.getForUser(userId, unreadOnly, page, size));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<UnreadCountResponse> unreadCount(
            @AuthenticationPrincipal User currentUser
    ) {
        UUID userId = requireUserId(currentUser);
        return ResponseEntity.ok(new UnreadCountResponse(notificationService.getUnreadCount(userId)));
    }

    @PatchMapping("/{id}/read")
    public ResponseEntity<NotificationDto> markAsRead(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id
    ) {
        UUID userId = requireUserId(currentUser);
        return ResponseEntity.ok(notificationService.markAsRead(userId, id));
    }

    @PostMapping("/read-all")
    public ResponseEntity<MarkAllReadResponse> markAllAsRead(
            @AuthenticationPrincipal User currentUser
    ) {
        UUID userId = requireUserId(currentUser);
        int updated = notificationService.markAllAsRead(userId);
        long unreadCount = notificationService.getUnreadCount(userId);
        return ResponseEntity.ok(new MarkAllReadResponse(updated, unreadCount));
    }

    private static UUID requireUserId(User currentUser) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new AccessDeniedException("Authentication is required");
        }
        return currentUser.getId();
    }
}
