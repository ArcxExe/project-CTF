package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import jakarta.annotation.PreDestroy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Predicate;

/** Only invalidations travel over SSE. Fresh HTTP requests recheck membership. */
@Component
public class ChatEvents {
    static final int MAX_SUBSCRIPTIONS_PER_USER = 5;
    static final int MAX_SUBSCRIPTIONS_GLOBAL = 400;
    static final long SEND_TIMEOUT_MS = 5_000L;

    record Changed(UUID account, UUID teacher) {}
    record Broadcast(Set<UUID> accounts) {}
    record StaffOnly(UUID staffId) {}

    private record Subscriber(SseEmitter emitter, UUID userId, boolean staff, ReentrantLock lock) {}

    private final CopyOnWriteArrayList<Subscriber> subscribers = new CopyOnWriteArrayList<>();
    private final ExecutorService dispatchExecutor = Executors.newFixedThreadPool(2, runnable -> {
        Thread thread = new Thread(runnable, "chat-sse-dispatch");
        thread.setDaemon(true);
        return thread;
    });
    private final ExecutorService sendExecutor = Executors.newVirtualThreadPerTaskExecutor();

    @PreDestroy
    public void shutdown() {
        dispatchExecutor.shutdownNow();
        sendExecutor.shutdownNow();
    }

    int activeSubscriberCount() {
        return subscribers.size();
    }

    SseEmitter subscribe(UUID user, boolean staff, Instant expires) {
        long ttl = expires == null ? 600_000L : Duration.between(Instant.now(), expires).toMillis();
        var stream = new SseEmitter(Math.clamp(ttl, 1L, 600_000L));
        var sub = new Subscriber(stream, user, staff, new ReentrantLock());

        // Register callbacks before exposing the subscriber in the live list.
        stream.onCompletion(() -> subscribers.remove(sub));
        stream.onError(e -> evict(sub));
        stream.onTimeout(() -> evict(sub));

        synchronized (this) {
            if (user != null) {
                List<Subscriber> sameUser = subscribers.stream()
                        .filter(existing -> user.equals(existing.userId()))
                        .toList();
                if (sameUser.size() >= MAX_SUBSCRIPTIONS_PER_USER) {
                    int toEvict = sameUser.size() - MAX_SUBSCRIPTIONS_PER_USER + 1;
                    for (int i = 0; i < toEvict; i++) {
                        evict(sameUser.get(i));
                    }
                }
            }
            while (subscribers.size() >= MAX_SUBSCRIPTIONS_GLOBAL && !subscribers.isEmpty()) {
                evict(subscribers.getFirst());
            }
            subscribers.add(sub);
        }

        if (!sendSync(sub, "refresh")) {
            evict(sub);
        }
        return stream;
    }

    @TransactionalEventListener
    public void broadcast(Broadcast change) {
        dispatchAsync(sub -> sub.staff() || change.accounts().contains(sub.userId()), "refresh");
    }

    @TransactionalEventListener
    public void changed(Changed change) {
        dispatchAsync(sub -> change.teacher() == null || sub.staff() || sub.userId().equals(change.account()), "refresh");
    }

    @TransactionalEventListener
    public void staffOnly(StaffOnly change) {
        dispatchAsync(sub -> sub.userId().equals(change.staffId()), "refresh");
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void notificationsUpdated(NotificationsPersistedEvent event) {
        if (event == null || event.userIds() == null || event.userIds().isEmpty()) {
            return;
        }
        dispatchAsync(sub -> event.userIds().contains(sub.userId()), "notifications");
    }

    @Scheduled(fixedDelay = 25000)
    void keepAlive() {
        dispatchAsync(sub -> true, "ping");
    }

    private void dispatchAsync(Predicate<Subscriber> filter, String eventName) {
        if (subscribers.isEmpty()) {
            return;
        }
        List<Subscriber> targets = new ArrayList<>();
        for (Subscriber sub : subscribers) {
            if (filter.test(sub)) {
                targets.add(sub);
            }
        }
        if (targets.isEmpty()) {
            return;
        }
        dispatchExecutor.execute(() -> {
            List<CompletableFuture<Void>> futures = new ArrayList<>(targets.size());
            for (Subscriber sub : targets) {
                futures.add(CompletableFuture
                        .runAsync(() -> sendWithLock(sub, eventName), sendExecutor)
                        .orTimeout(SEND_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                        .exceptionally(ex -> {
                            evict(sub);
                            return null;
                        }));
            }
            CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).join();
        });
    }

    private boolean sendSync(Subscriber sub, String eventName) {
        boolean locked = false;
        try {
            locked = sub.lock().tryLock(SEND_TIMEOUT_MS, TimeUnit.MILLISECONDS);
            if (!locked) {
                return false;
            }
            sub.emitter().send(SseEmitter.event().name(eventName).data("1"));
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (locked) {
                sub.lock().unlock();
            }
        }
    }

    private void sendWithLock(Subscriber sub, String eventName) {
        boolean locked = false;
        try {
            locked = sub.lock().tryLock(SEND_TIMEOUT_MS, TimeUnit.MILLISECONDS);
            if (!locked) {
                evict(sub);
                return;
            }
            if (!subscribers.contains(sub)) {
                return;
            }
            sub.emitter().send(SseEmitter.event().name(eventName).data("1"));
        } catch (Exception e) {
            evict(sub);
        } finally {
            if (locked) {
                sub.lock().unlock();
            }
        }
    }

    private void evict(Subscriber sub) {
        if (sub == null) {
            return;
        }
        subscribers.remove(sub);
        try {
            sub.emitter().complete();
        } catch (Exception ignored) {
        }
    }
}
