package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.notifications.dto.ClearReadResponse;
import com.arcx.ctfplatform.notifications.dto.NotificationDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPageResponse;
import com.arcx.ctfplatform.notifications.entity.Notification;
import com.arcx.ctfplatform.notifications.entity.NotificationCategory;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.notifications.repository.NotificationRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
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

    private record TelegramRecipient(
            UUID id,
            long chatId,
            boolean tgTests,
            boolean tgCtf,
            boolean tgLabs,
            boolean tgKt,
            boolean tgCtfScore,
            boolean tgExam,
            boolean tgMaterials,
            boolean tgSchedule
    ) {
        boolean allows(NotificationType type) {
            return switch (NotificationCategory.fromType(type)) {
                case TESTS -> tgTests;
                case CTF -> tgCtf;
                case LABS -> tgLabs;
                case KT -> tgKt;
                case CTF_SCORE -> tgCtfScore;
                case EXAM -> tgExam;
                case MATERIALS -> tgMaterials;
                case SCHEDULE -> tgSchedule;
                case CHAT, SYSTEM -> true;
            };
        }
    }

    private final NotificationRepository notificationRepository;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Autowired(required = false)
    private JdbcClient jdbcClient;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    public void setUserRepository(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public void setJdbcClient(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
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
        Notification saved = notificationRepository.saveAndFlush(notification);
        if (saved != null) {
            boolean telegramQueued = enqueueTelegramNotifications(List.of(saved));
            publishPersistedEvent(List.of(saved), telegramQueued);
        }
        return saved;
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
        List<Notification> saved = notificationRepository.saveAllAndFlush(entities);
        if (saved != null && !saved.isEmpty()) {
            boolean telegramQueued = enqueueTelegramNotifications(saved);
            publishPersistedEvent(saved, telegramQueued);
        }
        return saved;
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
        return getForUser(userId, unreadOnly, null, page, size);
    }

    @Transactional(readOnly = true)
    public NotificationPageResponse getForUser(UUID userId, boolean unreadOnly, String category, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        PageRequest pageable = PageRequest.of(safePage, safeSize);
        Collection<NotificationType> types = NotificationCategory.typesForFilterGroup(category);

        Page<Notification> result;
        if (types.isEmpty()) {
            result = unreadOnly
                    ? notificationRepository.findByUserIdAndReadFalseOrderByCreatedAtDesc(userId, pageable)
                    : notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageable);
        } else {
            result = unreadOnly
                    ? notificationRepository.findByUserIdAndReadFalseAndTypeInOrderByCreatedAtDesc(userId, types, pageable)
                    : notificationRepository.findByUserIdAndTypeInOrderByCreatedAtDesc(userId, types, pageable);
        }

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

    @Transactional
    public void deleteNotification(UUID userId, UUID notificationId) {
        long deleted = notificationRepository.deleteByIdAndUserId(notificationId, userId);
        if (deleted == 0) {
            throw new NoSuchElementException("Notification not found");
        }
    }

    @Transactional
    public ClearReadResponse clearRead(UUID userId) {
        int deleted = notificationRepository.deleteReadByUserId(userId);
        long unreadCount = notificationRepository.countByUserIdAndReadFalse(userId);
        return new ClearReadResponse(deleted, unreadCount);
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

    private void publishPersistedEvent(List<Notification> saved, boolean telegramQueued) {
        if (eventPublisher == null || saved == null || saved.isEmpty()) {
            return;
        }
        Set<UUID> userIds = new LinkedHashSet<>();
        for (Notification n : saved) {
            if (n != null && n.getUserId() != null) {
                userIds.add(n.getUserId());
            }
        }
        if (!userIds.isEmpty()) {
            eventPublisher.publishEvent(new NotificationsPersistedEvent(Set.copyOf(userIds), telegramQueued));
        }
    }

    private boolean enqueueTelegramNotifications(List<Notification> saved) {
        if (jdbcClient == null || saved == null || saved.isEmpty()) {
            return false;
        }
        Set<UUID> userIds = new LinkedHashSet<>();
        for (Notification n : saved) {
            if (n != null && n.getUserId() != null) {
                userIds.add(n.getUserId());
            }
        }
        if (userIds.isEmpty()) {
            return false;
        }
        Map<UUID, TelegramRecipient> recipients = new HashMap<>();
        List<TelegramRecipient> rows = jdbcClient.sql("""
                SELECT u.id,
                       l.chat_id,
                       COALESCE(p.tg_tests, l.notify_grades) AS tg_tests,
                       COALESCE(p.tg_ctf, l.notify_events) AS tg_ctf,
                       COALESCE(p.tg_labs, l.notify_grades) AS tg_labs,
                       COALESCE(p.tg_kt, l.notify_grades) AS tg_kt,
                       COALESCE(p.tg_ctf_score, l.notify_grades) AS tg_ctf_score,
                       COALESCE(p.tg_exam, l.notify_grades) AS tg_exam,
                       COALESCE(p.tg_materials, l.notify_events) AS tg_materials,
                       COALESCE(p.tg_schedule, l.notify_events) AS tg_schedule
                FROM users u
                JOIN chat_telegram_links l ON l.teacher_id = u.id
                LEFT JOIN student_notification_preferences p ON p.user_id = u.id
                WHERE u.id IN (:ids)
                  AND u.role = 'STUDENT'
                  AND u.status = 'ACTIVE'
                  AND l.enabled
                  AND l.chat_id IS NOT NULL
                FOR SHARE OF l
                """).param("ids", userIds).query((rs, rowNum) -> new TelegramRecipient(
                rs.getObject(1, UUID.class),
                rs.getLong(2),
                rs.getBoolean(3),
                rs.getBoolean(4),
                rs.getBoolean(5),
                rs.getBoolean(6),
                rs.getBoolean(7),
                rs.getBoolean(8),
                rs.getBoolean(9),
                rs.getBoolean(10)
        )).list();
        for (TelegramRecipient row : rows) {
            recipients.put(row.id(), row);
        }
        if (recipients.isEmpty()) {
            return false;
        }
        boolean enqueued = false;
        for (Notification n : saved) {
            if (n == null || n.getId() == null) {
                continue;
            }
            TelegramRecipient recipient = recipients.get(n.getUserId());
            if (recipient == null) {
                continue;
            }
            NotificationType type = n.getType() != null ? n.getType() : NotificationType.SYSTEM;
            if (!recipient.allows(type)) {
                continue;
            }
            int inserted = jdbcClient.sql("""
                    INSERT INTO telegram_notification_queue(notification_id, user_id, chat_id, type, title, body, link)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (notification_id) DO NOTHING
                    """).params(
                    n.getId(),
                    n.getUserId(),
                    recipient.chatId(),
                    type.name(),
                    n.getTitle(),
                    n.getBody(),
                    n.getLink()
            ).update();
            if (inserted > 0) {
                enqueued = true;
            }
        }
        return enqueued;
    }
}
