package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.notifications.dto.NotificationDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPageResponse;
import com.arcx.ctfplatform.notifications.entity.Notification;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.repository.NotificationRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private static final int MAX_TITLE_LENGTH = 255;
    private static final int MAX_LINK_LENGTH = 512;
    private static final int MAX_PAGE_SIZE = 100;

    private final NotificationRepository notificationRepository;

    @Autowired(required = false)
    private UserRepository userRepository;

    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Transactional
    public Notification notifyUser(
            UUID userId,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        if (userId == null) {
            return null;
        }
        Notification notification = buildNotification(userId, type, title, body, link);
        return notificationRepository.save(notification);
    }

    @Transactional
    public List<Notification> notifyUsers(
            Collection<UUID> userIds,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        if (userIds == null || userIds.isEmpty()) {
            return Collections.emptyList();
        }
        Set<UUID> uniqueUserIds = new LinkedHashSet<>();
        for (UUID id : userIds) {
            if (id != null) {
                uniqueUserIds.add(id);
            }
        }
        if (uniqueUserIds.isEmpty()) {
            return Collections.emptyList();
        }

        List<Notification> entities = new ArrayList<>(uniqueUserIds.size());
        for (UUID userId : uniqueUserIds) {
            entities.add(buildNotification(userId, type, title, body, link));
        }
        return notificationRepository.saveAll(entities);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public List<Notification> notifyExistingUsersInNewTx(
            Collection<UUID> userIds,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        if (userIds == null || userIds.isEmpty()) {
            return Collections.emptyList();
        }
        Set<UUID> uniqueUserIds = new LinkedHashSet<>();
        for (UUID id : userIds) {
            if (id != null) {
                uniqueUserIds.add(id);
            }
        }
        if (uniqueUserIds.isEmpty()) {
            return Collections.emptyList();
        }
        if (userRepository != null) {
            Set<UUID> existingIds = userRepository.findAllById(uniqueUserIds).stream()
                    .map(User::getId)
                    .collect(Collectors.toSet());
            uniqueUserIds.retainAll(existingIds);
            if (uniqueUserIds.isEmpty()) {
                return Collections.emptyList();
            }
        }
        return notifyUsers(uniqueUserIds, type, title, body, link);
    }

    @Transactional(readOnly = true)
    public NotificationPageResponse getForUser(UUID userId, boolean unreadOnly, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        PageRequest pageable = PageRequest.of(safePage, safeSize);

        Page<Notification> result = unreadOnly
                ? notificationRepository.findByUserIdAndReadFalseOrderByCreatedAtDesc(userId, pageable)
                : notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);

        long unreadCount = notificationRepository.countByUserIdAndReadFalse(userId);
        List<NotificationDto> items = result.getContent().stream()
                .map(NotificationDto::from)
                .toList();

        return new NotificationPageResponse(
                items,
                unreadCount,
                result.getTotalElements(),
                result.getTotalPages(),
                result.getNumber()
        );
    }

    @Transactional(readOnly = true)
    public long getUnreadCount(UUID userId) {
        return notificationRepository.countByUserIdAndReadFalse(userId);
    }

    @Transactional
    public NotificationDto markAsRead(UUID userId, UUID notificationId) {
        Notification notification = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new NoSuchElementException("Notification not found"));
        if (!notification.isRead()) {
            notification.setRead(true);
            notification = notificationRepository.save(notification);
        }
        return NotificationDto.from(notification);
    }

    @Transactional
    public int markAllAsRead(UUID userId) {
        return notificationRepository.markAllReadByUserId(userId);
    }

    private Notification buildNotification(
            UUID userId,
            NotificationType type,
            String title,
            String body,
            String link
    ) {
        String safeTitle = truncate(title != null && !title.isBlank() ? title.trim() : "Уведомление", MAX_TITLE_LENGTH);
        String safeBody = body != null && !body.isBlank() ? body.trim() : null;
        String safeLink = link != null && !link.isBlank() ? truncate(link.trim(), MAX_LINK_LENGTH) : null;
        return Notification.builder()
                .userId(userId)
                .type(type != null ? type : NotificationType.SYSTEM)
                .title(safeTitle)
                .body(safeBody)
                .link(safeLink)
                .read(false)
                .build();
    }

    private static String truncate(String value, int maxLength) {
        if (value == null || value.length() <= maxLength) {
            return value;
        }
        return value.substring(0, maxLength - 1) + "…";
    }
}
