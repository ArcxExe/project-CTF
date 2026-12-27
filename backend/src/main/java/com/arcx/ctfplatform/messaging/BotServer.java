package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.annotation.PreDestroy;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Only the backend can reach the bot's private configuration endpoint. */
@RestController
@RequestMapping("/api/messages/telegram/server")
public class BotServer {
    private static final long READY_CACHE_TTL_NANOS = 3_000_000_000L;

    private final boolean managed;
    private final BridgeConfig config;
    private final AuditService auditService;
    private final RestClient statusClient;
    private final RestClient updateClient;
    private final RestClient wakeClient;
    private final ExecutorService wakeExecutor = Executors.newVirtualThreadPerTaskExecutor();
    private final AtomicBoolean wakeInFlight = new AtomicBoolean(false);
    private volatile CachedState cachedState;

    private record CachedState(boolean ready, String username, long expiresAtNanos) {}

    public BotServer(
            BridgeConfig config,
            AuditService auditService,
            @Value("${CHAT_SERVER_BOT:false}") boolean managed,
            @Value("${CHAT_BRIDGE_SECRET:}") String secret,
            @Value("${CHAT_BOT_INTERNAL_URL:http://telegram:8787}") String baseUrl
    ) {
        this.config = config;
        this.auditService = auditService;
        this.managed = managed;

        var statusHttp = new SimpleClientHttpRequestFactory();
        statusHttp.setConnectTimeout(Duration.ofSeconds(2));
        statusHttp.setReadTimeout(Duration.ofSeconds(3));
        this.statusClient = RestClient.builder().baseUrl(baseUrl)
                .requestFactory(statusHttp).defaultHeader("X-Chat-Key", secret).build();

        var updateHttp = new SimpleClientHttpRequestFactory();
        updateHttp.setConnectTimeout(Duration.ofSeconds(2));
        updateHttp.setReadTimeout(Duration.ofSeconds(20));
        this.updateClient = RestClient.builder().baseUrl(baseUrl)
                .requestFactory(updateHttp).defaultHeader("X-Chat-Key", secret).build();

        var wakeHttp = new SimpleClientHttpRequestFactory();
        wakeHttp.setConnectTimeout(Duration.ofSeconds(1));
        wakeHttp.setReadTimeout(Duration.ofSeconds(1));
        this.wakeClient = RestClient.builder().baseUrl(baseUrl)
                .requestFactory(wakeHttp).defaultHeader("X-Chat-Key", secret).build();
    }

    @PreDestroy
    public void shutdown() {
        wakeExecutor.shutdownNow();
    }

    void wakeDelivery() {
        if (!managed || !config.configured()) {
            return;
        }
        if (!wakeInFlight.compareAndSet(false, true)) {
            return;
        }
        wakeExecutor.execute(() -> {
            try {
                wakeClient.post().uri("/wake").retrieve().toBodilessEntity();
            } catch (RestClientException ignored) {
                // Fallback polling loop in the bot worker will pick up pending work.
            } finally {
                wakeInFlight.set(false);
            }
        });
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChatChanged(ChatEvents.Changed event) {
        wakeDelivery();
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChatBroadcast(ChatEvents.Broadcast event) {
        wakeDelivery();
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onNotificationsPersisted(NotificationsPersistedEvent event) {
        if (event != null && event.telegramQueued()) {
            wakeDelivery();
        }
    }

    record Input(
            @Size(max = 32) String action,
            @Size(max = 16) String type,
            @Size(max = 64) String ip,
            @Min(1) @Max(65535) Integer port,
            @Size(max = 255) String login,
            @Size(max = 255) String password,
            @Size(max = 255) String serverName,
            @Size(max = 200) String token,
            @Size(max = 255) String platformUrl
    ) {
        @Override public String toString() { return "BotServer.Input[redacted]"; }
    }
    record Proxy(String type, String ip, int port, String serverName, boolean authenticated) {}
    record Status(
            String username,
            Boolean usernamePinned,
            Boolean direct,
            Proxy proxy,
            String platformUrl,
            boolean connected,
            boolean paused,
            String warning,
            String error
    ) {}
    record Settings(boolean managed, Status status) {}

    private Status unavailable(String error) {
        return new Status(config.username(), config.hasPinnedUsername(), false, null, "", false, false, null, error);
    }

    private Status call(Input input) {
        if (!config.configured()) {
            return unavailable("Задайте CHAT_BRIDGE_SECRET на сервере.");
        }
        try {
            var request = input == null
                    ? statusClient.get().uri("/settings")
                    : updateClient.put().uri("/settings").body(input);
            var result = request.retrieve().body(Status.class);
            if (result != null) {
                if (config.hasPinnedUsername()) {
                    if (config.username().equalsIgnoreCase(result.username())) {
                        return result;
                    }
                } else if (result.username() == null
                        || result.username().isEmpty()
                        || result.username().matches(BridgeConfig.USERNAME_PATTERN)) {
                    return result;
                }
            }
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode().value() == 413) {
                return unavailable("Слишком большой запрос настроек бота.");
            }
            // Never echo a request, response or exception containing credentials.
        } catch (RestClientException ignored) {
            // Never echo a request, response or exception containing credentials.
        }
        return unavailable("Сервис бота недоступен. Проверьте контейнер telegram и настройки сервера.");
    }

    private CachedState loadState() {
        CachedState existing = cachedState;
        long now = System.nanoTime();
        if (existing != null && now < existing.expiresAtNanos()) {
            return existing;
        }
        Status state = call(null);
        String resolvedUsername = state.username() != null && !state.username().isBlank()
                ? state.username()
                : config.username();
        boolean validUsername = resolvedUsername != null && resolvedUsername.matches(BridgeConfig.USERNAME_PATTERN);
        boolean ready = state.connected() && !state.paused() && state.error() == null && validUsername;
        CachedState next = new CachedState(ready, validUsername ? resolvedUsername : null, now + READY_CACHE_TTL_NANOS);
        cachedState = next;
        return next;
    }

    public boolean isBotReady() {
        return ready();
    }

    boolean ready() {
        if (!managed) return config.configured();
        return loadState().ready();
    }

    String botUsername() {
        if (!managed) return config.username();
        return loadState().username();
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Settings settings() {
        return new Settings(managed, managed ? call(null) : null);
    }

    @PutMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Settings update(@AuthenticationPrincipal User user, @Valid @RequestBody Input input) {
        if (!managed) throw new IllegalStateException("Серверный бот выключен");
        cachedState = null;
        Status status = call(input);
        cachedState = null;
        if (auditService != null && user != null) {
            auditService.logEvent(
                    user.getId(),
                    user.getUsername(),
                    user.getRole() != null ? user.getRole().name() : null,
                    "CHAT_BOT_SETTINGS_UPDATE",
                    "telegram-bot",
                    null,
                    "action=" + input.action()
                            + ",type=" + input.type()
                            + ",ip=" + input.ip()
                            + ",port=" + input.port()
                            + ",platformUrl=" + input.platformUrl()
                            + ",ok=" + (status.error() == null),
                    null
            );
        }
        return new Settings(true, status);
    }
}
