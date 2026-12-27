package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;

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
    private volatile CachedReady cachedReady;

    private record CachedReady(boolean value, long expiresAtNanos) {}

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
    }

    record Input(
            @Size(max = 32) String action,
            @Size(max = 16) String type,
            @Size(max = 64) String ip,
            @Min(1) @Max(65535) Integer port,
            @Size(max = 255) String login,
            @Size(max = 255) String password,
            @Size(max = 255) String serverName,
            @Size(max = 200) String token
    ) {
        @Override public String toString() { return "BotServer.Input[redacted]"; }
    }
    record Proxy(String type, String ip, int port, String serverName, boolean authenticated) {}
    record Status(String username, Proxy proxy, boolean connected, boolean paused, String warning, String error) {}
    record Settings(boolean managed, Status status) {}

    private Status unavailable(String error) {
        return new Status(config.username(),null,false,false,null,error);
    }

    private Status call(Input input) {
        if (!config.configured()) return unavailable("Задайте CHAT_BOT_USERNAME и CHAT_BRIDGE_SECRET на сервере.");
        try {
            var request = input == null
                    ? statusClient.get().uri("/settings")
                    : updateClient.put().uri("/settings").body(input);
            var result = request.retrieve().body(Status.class);
            if (result != null && config.username() != null && config.username().equalsIgnoreCase(result.username())) {
                return result;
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

    boolean ready() {
        if (!managed) return config.configured();
        CachedReady existing = cachedReady;
        long now = System.nanoTime();
        if (existing != null && now < existing.expiresAtNanos()) {
            return existing.value();
        }
        Status state = call(null);
        boolean ready = state.connected && !state.paused && state.error == null;
        cachedReady = new CachedReady(ready, now + READY_CACHE_TTL_NANOS);
        return ready;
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
        cachedReady = null;
        Status status = call(input);
        cachedReady = null;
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
                            + ",ok=" + (status.error() == null),
                    null
            );
        }
        return new Settings(true, status);
    }
}
