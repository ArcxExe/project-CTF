package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationEventListener {

    private final NotificationService notificationService;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onNotificationEvent(NotificationEvent event) {
        if (event == null || event.userIds() == null || event.userIds().isEmpty()) {
            return;
        }
        try {
            notificationService.notifyExistingUsersInNewTx(
                    event.userIds(),
                    event.type(),
                    event.title(),
                    event.body(),
                    event.link()
            );
        } catch (Exception ex) {
            log.warn("Failed to persist notification event type={} title='{}': {}",
                    event.type(), event.title(), ex.getMessage());
        }
    }
}
