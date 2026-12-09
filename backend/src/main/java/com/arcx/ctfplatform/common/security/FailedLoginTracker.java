package com.arcx.ctfplatform.common.security;

import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Простой in-memory счётчик неудачных попыток входа по IP.
 * Дополняет существующий AuthRateLimitFilter (который считает все запросы).
 * При превышении лимита неудач — временная блокировка IP.
 *
 * Для прода при нескольких инстансах лучше заменить на Redis, но для учебного проекта достаточно.
 */
@Component
public class FailedLoginTracker {

    private static final int MAX_FAILED_ATTEMPTS = 8;
    private static final long WINDOW_SECONDS = 5 * 60;          // 5 минут
    private static final long BLOCK_SECONDS = 15 * 60;          // 15 минут блокировки
    private static final int MAX_TRACKED_KEYS = 2048;

    private final ConcurrentHashMap<String, AttemptWindow> attempts = new ConcurrentHashMap<>();

    /**
     * Вызывать при каждой неудачной попытке входа.
     * @return true, если после этой попытки IP следует заблокировать
     */
    public boolean recordFailure(String clientIp) {
        if (clientIp == null || clientIp.isBlank()) {
            return false;
        }
        long now = Instant.now().getEpochSecond();
        AttemptWindow window = attempts.compute(clientIp, (k, existing) -> {
            if (existing == null || now - existing.windowStart >= WINDOW_SECONDS) {
                return new AttemptWindow(now, new AtomicInteger(1), 0);
            }
            existing.count.incrementAndGet();
            return existing;
        });

        if (window.count.get() >= MAX_FAILED_ATTEMPTS) {
            window.blockedUntil = now + BLOCK_SECONDS;
            return true;
        }
        return false;
    }

    public boolean isBlocked(String clientIp) {
        if (clientIp == null) return false;
        AttemptWindow window = attempts.get(clientIp);
        if (window == null) return false;
        long now = Instant.now().getEpochSecond();
        if (window.blockedUntil > now) {
            return true;
        }
        if (now - window.windowStart >= WINDOW_SECONDS) {
            attempts.remove(clientIp);
        }
        return false;
    }

    public void cleanup() {
        long now = Instant.now().getEpochSecond();
        Iterator<Map.Entry<String, AttemptWindow>> it = attempts.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, AttemptWindow> e = it.next();
            if (now - e.getValue().windowStart >= WINDOW_SECONDS && e.getValue().blockedUntil < now) {
                it.remove();
            }
        }
        if (attempts.size() > MAX_TRACKED_KEYS) {
            attempts.clear(); // грубая защита от разрастания памяти
        }
    }

    private static class AttemptWindow {
        final long windowStart;
        final AtomicInteger count;
        long blockedUntil;

        AttemptWindow(long windowStart, AtomicInteger count, long blockedUntil) {
            this.windowStart = windowStart;
            this.count = count;
            this.blockedUntil = blockedUntil;
        }
    }
}
