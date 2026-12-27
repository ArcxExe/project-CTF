package com.arcx.ctfplatform.messaging;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Duration;

/** Only the backend can reach the bot's private configuration endpoint. */
@RestController
@RequestMapping("/api/messages/telegram/server")
public class BotServer {
    private final boolean managed;
    private final BridgeConfig config;
    private final RestClient client;

    public BotServer(BridgeConfig config, @Value("${CHAT_SERVER_BOT:false}") boolean managed,
                     @Value("${CHAT_BRIDGE_SECRET:}") String secret) {
        this.config = config;
        this.managed = managed;
        var http = new SimpleClientHttpRequestFactory();
        http.setConnectTimeout(Duration.ofSeconds(2));
        http.setReadTimeout(Duration.ofSeconds(20));
        this.client = RestClient.builder().baseUrl("http://telegram:8787")
                .requestFactory(http).defaultHeader("X-Chat-Key", secret).build();
    }

    record Input(String action, String type, String ip, Integer port, String login, String password,
                 String serverName, String token) {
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
            var request = input == null ? client.get().uri("/settings") : client.put().uri("/settings").body(input);
            var result = request.retrieve().body(Status.class);
            if (result != null && result.username().equalsIgnoreCase(config.username())) return result;
        } catch (RestClientException ignored) {
            // Never echo a request, response or exception containing credentials.
        }
        return unavailable("Сервис бота недоступен. Проверьте контейнер telegram и настройки сервера.");
    }

    boolean ready() {
        if (!managed) return config.configured();
        Status state = call(null);
        return state.connected && !state.paused;
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Settings settings() {
        return new Settings(managed, managed ? call(null) : null);
    }

    @PutMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Settings update(@RequestBody Input input) {
        if (!managed) throw new IllegalStateException("Серверный бот выключен");
        return new Settings(true,call(input));
    }
}
