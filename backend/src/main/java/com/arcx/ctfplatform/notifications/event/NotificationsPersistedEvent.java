package com.arcx.ctfplatform.notifications.event;

import java.util.Set;
import java.util.UUID;

public record NotificationsPersistedEvent(Set<UUID> userIds, boolean telegramQueued) {}
