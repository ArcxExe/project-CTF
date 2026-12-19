package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.CrashDto.State;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/** Track validated requests while they wait for a transaction or a student lock on this server. */
@Component
@RequiredArgsConstructor
public class CrashCashoutRequests {
    private record Key(UUID userId, UUID flightId) {}

    private final TimeProvider clock;
    private final Map<Key, Instant> pending = new HashMap<>();

    public State submit(UUID userId, UUID flightId, Supplier<State> settle) {
        var key = new Key(userId, flightId);
        synchronized (pending) {
            if (pending.putIfAbsent(key, clock.now()) != null)
                throw new IllegalStateException("Вывод уже обрабатывается");
        }
        try {
            return settle.get();
        } finally {
            synchronized (pending) {
                pending.remove(key);
            }
        }
    }

    // Neither the scheduler nor another tab may advance past an unprocessed cashout.
    Instant checkedAt(UUID userId, UUID flightId, Instant now) {
        synchronized (pending) {
            var received = pending.get(new Key(userId, flightId));
            return received != null && received.isBefore(now) ? received : now;
        }
    }
}
