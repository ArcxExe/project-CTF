package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class NotificationEventListenerTest {

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private NotificationEventListener listener;

    @Test
    void swallowsExceptionsSoPrimaryTransactionIsUnaffected() {
        UUID userId = UUID.randomUUID();
        doThrow(new RuntimeException("DB down"))
                .when(notificationService)
                .notifyExistingUsersInNewTx(any(), any(), any(), any(), any());

        assertThatCode(() -> listener.onNotificationEvent(
                NotificationEvent.forUser(userId, NotificationType.SYSTEM, "Title", "Body", "/participant/profile")
        )).doesNotThrowAnyException();
    }

    @Test
    void skipsNullOrEmptyEvents() {
        listener.onNotificationEvent(null);
        listener.onNotificationEvent(NotificationEvent.forUsers(List.of(), NotificationType.SYSTEM, "T", "B", "/"));
        verify(notificationService, never()).notifyExistingUsersInNewTx(any(), any(), any(), any(), any());
    }
}
