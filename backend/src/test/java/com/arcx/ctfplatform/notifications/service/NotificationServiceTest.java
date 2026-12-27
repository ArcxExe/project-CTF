package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.notifications.dto.NotificationDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPageResponse;
import com.arcx.ctfplatform.notifications.entity.Notification;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.notifications.repository.NotificationRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.ResultSet;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private NotificationService notificationService;

    @Test
    void notifyUserIgnoresNullUserId() {
        Notification result = notificationService.notifyUser(null, NotificationType.SYSTEM, "T", "B", "/");
        assertThat(result).isNull();
        verify(notificationRepository, never()).saveAndFlush(any());
        verify(notificationRepository, never()).save(any());
    }

    @Test
    void notifyUserSavesTruncatedAndNormalizedFields() {
        UUID userId = UUID.randomUUID();
        when(notificationRepository.saveAndFlush(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));

        String longTitle = "A".repeat(300);
        String longLink = "/" + "x".repeat(600);
        Notification saved = notificationService.notifyUser(userId, null, longTitle, "   ", longLink);

        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getType()).isEqualTo(NotificationType.SYSTEM);
        assertThat(saved.getTitle()).hasSize(255).endsWith("…");
        assertThat(saved.getBody()).isNull();
        assertThat(saved.getLink()).hasSize(512).endsWith("…");
        assertThat(saved.isRead()).isFalse();
    }

    @Test
    void notifyUsersDeduplicatesAndIgnoresNulls() {
        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        when(notificationRepository.saveAllAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        List<Notification> saved = notificationService.notifyUsers(
                Arrays.asList(u1, null, u2, u1),
                NotificationType.MATERIAL_PUBLISHED,
                "Новый материал",
                "Лекция 1",
                "/participant/materials"
        );

        assertThat(saved).hasSize(2);
        assertThat(saved).extracting(Notification::getUserId).containsExactly(u1, u2);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Notification>> captor = ArgumentCaptor.forClass(List.class);
        verify(notificationRepository).saveAllAndFlush(captor.capture());
        assertThat(captor.getValue()).hasSize(2);
    }

    @Test
    void notifyExistingUsersInNewTxFiltersMissingUsers() {
        notificationService.setUserRepository(userRepository);
        UUID existing = UUID.randomUUID();
        UUID deleted = UUID.randomUUID();
        when(userRepository.findAllById(any()))
                .thenReturn(List.of(User.builder().id(existing).build()));
        when(notificationRepository.saveAllAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        List<Notification> saved = notificationService.notifyExistingUsersInNewTx(
                List.of(existing, deleted),
                NotificationType.BINDING_STATUS,
                "Отклонено",
                "Привязка отклонена",
                "/participant/profile"
        );

        assertThat(saved).hasSize(1);
        assertThat(saved.get(0).getUserId()).isEqualTo(existing);
    }

    @Test
    void getForUserRespectsUnreadOnlyAndClampsPagination() {
        UUID userId = UUID.randomUUID();
        Notification n = Notification.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .type(NotificationType.LAB_UPDATED)
                .title("ЛР №1 зачтена")
                .read(false)
                .createdAt(Instant.now())
                .build();

        when(notificationRepository.findByUserIdAndReadFalseOrderByCreatedAtDesc(eq(userId), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(n), PageRequest.of(0, 100), 1));
        when(notificationRepository.countByUserIdAndReadFalse(userId)).thenReturn(3L);

        NotificationPageResponse response = notificationService.getForUser(userId, true, -2, 500);

        assertThat(response.items()).hasSize(1);
        assertThat(response.unreadCount()).isEqualTo(3L);
        assertThat(response.totalElements()).isEqualTo(1L);
        assertThat(response.totalPages()).isEqualTo(1);
        assertThat(response.page()).isZero();

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(notificationRepository).findByUserIdAndReadFalseOrderByCreatedAtDesc(eq(userId), pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageNumber()).isZero();
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(100);
    }

    @Test
    void markAsReadIsStrictlyScopedToUser() {
        UUID userId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();

        when(notificationRepository.findByIdAndUserId(notifId, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> notificationService.markAsRead(userId, notifId))
                .isInstanceOf(NoSuchElementException.class)
                .hasMessage("Notification not found");

        Notification unread = Notification.builder()
                .id(notifId)
                .userId(userId)
                .type(NotificationType.SCORE_ADJUSTMENT)
                .title("+5")
                .read(false)
                .createdAt(Instant.now())
                .build();
        when(notificationRepository.findByIdAndUserId(notifId, userId)).thenReturn(Optional.of(unread));
        when(notificationRepository.save(unread)).thenReturn(unread);

        NotificationDto dto = notificationService.markAsRead(userId, notifId);
        assertThat(dto.read()).isTrue();
        verify(notificationRepository).save(unread);
    }

    @Test
    void markAsReadIsIdempotentWhenAlreadyRead() {
        UUID userId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();
        Notification alreadyRead = Notification.builder()
                .id(notifId)
                .userId(userId)
                .type(NotificationType.SYSTEM)
                .title("Info")
                .read(true)
                .createdAt(Instant.now())
                .build();
        when(notificationRepository.findByIdAndUserId(notifId, userId)).thenReturn(Optional.of(alreadyRead));

        NotificationDto dto = notificationService.markAsRead(userId, notifId);
        assertThat(dto.read()).isTrue();
        verify(notificationRepository, never()).save(any());
    }

    @Test
    void markAllAsReadAndUnreadCountDelegateToRepository() {
        UUID userId = UUID.randomUUID();
        when(notificationRepository.markAllReadByUserId(userId)).thenReturn(4);
        when(notificationRepository.countByUserIdAndReadFalse(userId)).thenReturn(2L);

        assertThat(notificationService.markAllAsRead(userId)).isEqualTo(4);
        assertThat(notificationService.getUnreadCount(userId)).isEqualTo(2L);
    }

    @Test
    void notifyUserAndNotifyUsersPublishPersistedEvent() {
        ApplicationEventPublisher publisher = org.mockito.Mockito.mock(ApplicationEventPublisher.class);
        notificationService.setEventPublisher(publisher);

        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        when(notificationRepository.saveAndFlush(any(Notification.class))).thenAnswer(inv -> inv.getArgument(0));
        when(notificationRepository.saveAllAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        notificationService.notifyUser(u1, NotificationType.EXAM_GRADE_UPDATED, "Экзамен: 5", "Обновлено", "/participant/profile");
        notificationService.notifyUsers(List.of(u1, u2), NotificationType.LAB_UPDATED, "ЛР", "Зачтено", "/participant/labs");

        ArgumentCaptor<NotificationsPersistedEvent> captor = ArgumentCaptor.forClass(NotificationsPersistedEvent.class);
        verify(publisher, org.mockito.Mockito.times(2)).publishEvent(captor.capture());

        assertThat(captor.getAllValues().get(0).userIds()).containsExactly(u1);
        assertThat(captor.getAllValues().get(0).telegramQueued()).isFalse();
        assertThat(captor.getAllValues().get(1).userIds()).containsExactlyInAnyOrder(u1, u2);
    }

    @Test
    void notifyUsersFlushesNotificationsBeforeEnqueueingTelegramQueue() throws Exception {
        JdbcClient jdbcClient = mock(JdbcClient.class);
        JdbcClient.StatementSpec selectSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.StatementSpec insertSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<Object> mappedQuerySpec = mock(JdbcClient.MappedQuerySpec.class);
        ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
        notificationService.setJdbcClient(jdbcClient);
        notificationService.setEventPublisher(publisher);

        UUID userId = UUID.randomUUID();
        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject(1, UUID.class)).thenReturn(userId);
        when(rs.getLong(2)).thenReturn(123456L);
        when(rs.getBoolean(3)).thenReturn(true);
        when(rs.getBoolean(4)).thenReturn(true);
        when(rs.getBoolean(5)).thenReturn(true);
        when(rs.getBoolean(6)).thenReturn(true);
        when(rs.getBoolean(7)).thenReturn(true);
        when(rs.getBoolean(8)).thenReturn(true);
        when(rs.getBoolean(9)).thenReturn(true);

        when(notificationRepository.saveAllAndFlush(any())).thenAnswer(inv -> {
            List<Notification> entities = inv.getArgument(0);
            for (Notification entity : entities) {
                entity.setId(UUID.randomUUID());
            }
            return entities;
        });

        when(jdbcClient.sql(anyString())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            return sql.contains("INSERT INTO telegram_notification_queue") ? insertSpec : selectSpec;
        });
        when(selectSpec.param(eq("ids"), any())).thenReturn(selectSpec);
        when(selectSpec.query(any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<Object> mapper = inv.getArgument(0);
            Object mapped = mapper.mapRow(rs, 0);
            when(mappedQuerySpec.list()).thenReturn(List.of(mapped));
            return mappedQuerySpec;
        });
        when(insertSpec.params(any(Object[].class))).thenReturn(insertSpec);
        when(insertSpec.update()).thenReturn(1);

        notificationService.notifyUsers(
                List.of(userId),
                NotificationType.EXAM_GRADE_UPDATED,
                "Оценка за экзамен: 4",
                "Обновлена в ведомости",
                "/participant/profile"
        );

        InOrder order = inOrder(notificationRepository, jdbcClient);
        order.verify(notificationRepository).saveAllAndFlush(any());
        order.verify(jdbcClient).sql(org.mockito.ArgumentMatchers.contains("SELECT u.id"));
        order.verify(jdbcClient).sql(org.mockito.ArgumentMatchers.contains("INSERT INTO telegram_notification_queue"));

        ArgumentCaptor<NotificationsPersistedEvent> eventCaptor = ArgumentCaptor.forClass(NotificationsPersistedEvent.class);
        verify(publisher).publishEvent(eventCaptor.capture());
        assertThat(eventCaptor.getValue().userIds()).containsExactly(userId);
        assertThat(eventCaptor.getValue().telegramQueued()).isTrue();
    }

    @Test
    void notifyUserFlushesNotificationBeforeEnqueueingTelegramQueue() throws Exception {
        JdbcClient jdbcClient = mock(JdbcClient.class);
        JdbcClient.StatementSpec selectSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.StatementSpec insertSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<Object> mappedQuerySpec = mock(JdbcClient.MappedQuerySpec.class);
        ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
        notificationService.setJdbcClient(jdbcClient);
        notificationService.setEventPublisher(publisher);

        UUID userId = UUID.randomUUID();
        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject(1, UUID.class)).thenReturn(userId);
        when(rs.getLong(2)).thenReturn(123456L);
        when(rs.getBoolean(3)).thenReturn(true);
        when(rs.getBoolean(4)).thenReturn(true);
        when(rs.getBoolean(5)).thenReturn(true);
        when(rs.getBoolean(6)).thenReturn(true);
        when(rs.getBoolean(7)).thenReturn(true);
        when(rs.getBoolean(8)).thenReturn(true);
        when(rs.getBoolean(9)).thenReturn(true);

        when(notificationRepository.saveAndFlush(any(Notification.class))).thenAnswer(inv -> {
            Notification entity = inv.getArgument(0);
            entity.setId(UUID.randomUUID());
            return entity;
        });

        when(jdbcClient.sql(anyString())).thenAnswer(inv -> {
            String sql = inv.getArgument(0);
            return sql.contains("INSERT INTO telegram_notification_queue") ? insertSpec : selectSpec;
        });
        when(selectSpec.param(eq("ids"), any())).thenReturn(selectSpec);
        when(selectSpec.query(any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<Object> mapper = inv.getArgument(0);
            Object mapped = mapper.mapRow(rs, 0);
            when(mappedQuerySpec.list()).thenReturn(List.of(mapped));
            return mappedQuerySpec;
        });
        when(insertSpec.params(any(Object[].class))).thenReturn(insertSpec);
        when(insertSpec.update()).thenReturn(1);

        notificationService.notifyUser(
                userId,
                NotificationType.CTF_SCORE_UPDATED,
                "Баллы CTF: +10",
                "Бонус",
                "/participant/profile"
        );

        InOrder order = inOrder(notificationRepository, jdbcClient);
        order.verify(notificationRepository).saveAndFlush(any(Notification.class));
        order.verify(jdbcClient).sql(org.mockito.ArgumentMatchers.contains("SELECT u.id"));
        order.verify(jdbcClient).sql(org.mockito.ArgumentMatchers.contains("INSERT INTO telegram_notification_queue"));

        ArgumentCaptor<NotificationsPersistedEvent> eventCaptor = ArgumentCaptor.forClass(NotificationsPersistedEvent.class);
        verify(publisher).publishEvent(eventCaptor.capture());
        assertThat(eventCaptor.getValue().userIds()).containsExactly(userId);
        assertThat(eventCaptor.getValue().telegramQueued()).isTrue();
    }

    @Test
    void deleteNotificationAndClearReadAreScopedToUser() {
        UUID userId = UUID.randomUUID();
        UUID notifId = UUID.randomUUID();
        when(notificationRepository.deleteByIdAndUserId(notifId, userId)).thenReturn(0L);
        assertThatThrownBy(() -> notificationService.deleteNotification(userId, notifId))
                .isInstanceOf(NoSuchElementException.class);

        when(notificationRepository.deleteByIdAndUserId(notifId, userId)).thenReturn(1L);
        notificationService.deleteNotification(userId, notifId);

        when(notificationRepository.deleteReadByUserId(userId)).thenReturn(3);
        when(notificationRepository.countByUserIdAndReadFalse(userId)).thenReturn(1L);
        var cleared = notificationService.clearRead(userId);
        assertThat(cleared.deleted()).isEqualTo(3);
        assertThat(cleared.unreadCount()).isEqualTo(1L);
    }
}
