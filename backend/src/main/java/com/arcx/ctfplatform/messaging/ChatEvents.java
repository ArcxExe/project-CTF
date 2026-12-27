package com.arcx.ctfplatform.messaging;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Only invalidations travel over SSE. Fresh HTTP requests recheck membership. */
@Component
public class ChatEvents {
    record Changed(UUID account, UUID teacher) {}
    record Broadcast(Set<UUID> accounts) {}

    record Viewer(UUID id, boolean staff) {}
    private final ConcurrentHashMap<SseEmitter, Viewer> clients = new ConcurrentHashMap<>();

    SseEmitter subscribe(UUID user, boolean staff, Instant expires) {
        long ttl = expires == null ? 600_000 : Duration.between(Instant.now(), expires).toMillis();
        var stream = new SseEmitter(Math.clamp(ttl, 1L, 600_000L));
        clients.put(stream, new Viewer(user,staff));
        stream.onCompletion(() -> clients.remove(stream));
        stream.onError(e -> clients.remove(stream));
        stream.onTimeout(stream::complete);
        signal(stream, "refresh");
        return stream;
    }

    @TransactionalEventListener
    public void broadcast(Broadcast change) {
        clients.forEach((stream, user) -> {
            if (user.staff() || change.accounts().contains(user.id())) signal(stream, "refresh");
        });
    }

    @TransactionalEventListener
    public void changed(Changed change) {
        clients.forEach((stream, user) -> {
            if (change.teacher() == null || user.staff() || user.id().equals(change.account())) {
                signal(stream, "refresh");
            }
        });
    }

    @Scheduled(fixedDelay = 25000)
    void keepAlive() {
        clients.keySet().forEach(stream -> signal(stream, "ping"));
    }

    private void signal(SseEmitter stream, String name) {
        try {
            stream.send(SseEmitter.event().name(name).data("1"));
        } catch (IOException | IllegalStateException e) {
            clients.remove(stream);
        }
    }
}
