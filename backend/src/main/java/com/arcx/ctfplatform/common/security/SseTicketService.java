package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.common.time.TimeProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Comparator;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

@Service
public class SseTicketService {

    public static final long DEFAULT_TTL_SECONDS = 30L;
    static final int MAX_TICKETS_PER_USER = 5;
    static final int MAX_GLOBAL_TICKETS = 2_000;

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    public record SseTicket(
            UUID userId,
            Instant expiresAt,
            Instant sessionExpiresAt
    ) {
    }

    private final ConcurrentHashMap<String, SseTicket> tickets = new ConcurrentHashMap<>();
    private final Supplier<Instant> nowSupplier;

    public SseTicketService() {
        this(Instant::now);
    }

    public SseTicketService(Supplier<Instant> nowSupplier) {
        this.nowSupplier = nowSupplier != null ? nowSupplier : Instant::now;
    }

    @Autowired
    public SseTicketService(TimeProvider timeProvider) {
        this(timeProvider != null ? timeProvider::now : Instant::now);
    }

    public String issueTicket(UUID userId, Instant sessionExpiresAt) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID is required to issue SSE ticket");
        }
        Instant now = nowSupplier.get();
        purgeExpired(now);

        var userEntries = tickets.entrySet().stream()
                .filter(e -> userId.equals(e.getValue().userId()))
                .sorted(Comparator.comparing(e -> e.getValue().expiresAt()))
                .toList();
        if (userEntries.size() >= MAX_TICKETS_PER_USER) {
            int toRemove = userEntries.size() - MAX_TICKETS_PER_USER + 1;
            for (int i = 0; i < toRemove; i++) {
                tickets.remove(userEntries.get(i).getKey());
            }
        }

        if (tickets.size() >= MAX_GLOBAL_TICKETS) {
            tickets.entrySet().stream()
                    .min(Comparator.comparing(e -> e.getValue().expiresAt()))
                    .map(Map.Entry::getKey)
                    .ifPresent(tickets::remove);
        }

        byte[] randomBytes = new byte[32];
        SECURE_RANDOM.nextBytes(randomBytes);
        String ticketValue = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

        Instant ticketExpiry = now.plus(Duration.ofSeconds(DEFAULT_TTL_SECONDS));
        if (sessionExpiresAt != null && sessionExpiresAt.isBefore(ticketExpiry)) {
            ticketExpiry = sessionExpiresAt;
        }

        tickets.put(ticketValue, new SseTicket(userId, ticketExpiry, sessionExpiresAt));
        return ticketValue;
    }

    public Optional<SseTicket> consumeTicket(String rawTicket) {
        if (rawTicket == null || rawTicket.isBlank() || rawTicket.length() > 128) {
            return Optional.empty();
        }
        SseTicket ticket = tickets.remove(rawTicket.trim());
        if (ticket == null) {
            return Optional.empty();
        }
        Instant now = nowSupplier.get();
        if (!ticket.expiresAt().isAfter(now)) {
            return Optional.empty();
        }
        if (ticket.sessionExpiresAt() != null && !ticket.sessionExpiresAt().isAfter(now)) {
            return Optional.empty();
        }
        return Optional.of(ticket);
    }

    private void purgeExpired(Instant now) {
        tickets.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(now));
    }
}
