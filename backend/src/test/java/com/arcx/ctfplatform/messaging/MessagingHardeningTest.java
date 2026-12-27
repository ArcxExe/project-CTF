package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class MessagingHardeningTest {

    private static final String VALID_KEY = "test-bridge-key-0123456789abcdef";

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private BridgeConfig configuredBridge(String secret, String username) {
        BridgeConfig config = new BridgeConfig();
        ReflectionTestUtils.setField(config, "secret", secret);
        ReflectionTestUtils.setField(config, "username", username);
        return config;
    }

    @Test
    void bridgeConfigAcceptsUnifiedSecretsAndRejectsInvalidValues() {
        assertThat(configuredBridge("a".repeat(32), "test_bot").configured()).isTrue();
        assertThat(configuredBridge("abc+def/ghi=0123456789-_ABCDEFGH", "My_Bot").configured()).isTrue();
        assertThat(configuredBridge("a".repeat(128), "mybot").configured()).isTrue();

        assertThat(configuredBridge("a".repeat(31), "test_bot").configured()).isFalse();
        assertThat(configuredBridge("a".repeat(129), "test_bot").configured()).isFalse();
        assertThat(configuredBridge("  " + "a".repeat(32) + "  ", "test_bot").configured()).isFalse();
        assertThat(configuredBridge("a".repeat(32), null).configured()).isFalse();
        assertThat(configuredBridge("a".repeat(32), "notabotname").configured()).isFalse();

        // In managed server-bot mode, CHAT_BOT_USERNAME is optional (auto-discovered via getMe)
        BridgeConfig managedEmpty = configuredBridge("a".repeat(32), "");
        ReflectionTestUtils.setField(managedEmpty, "managed", true);
        assertThat(managedEmpty.configured()).isTrue();
        assertThat(managedEmpty.hasPinnedUsername()).isFalse();

        BridgeConfig managedInvalid = configuredBridge("a".repeat(32), "notabotname");
        ReflectionTestUtils.setField(managedInvalid, "managed", true);
        assertThat(managedInvalid.configured()).isFalse();
    }

    @Test
    void bridgeAuthenticationFilterEnforcesRoleAndRateLimitsFailuresOnly() throws Exception {
        ObjectMapper mapper = JsonMapper.builder().findAndAddModules().build();
        TimeProvider tp = new TimeProvider(Clock.systemUTC());
        BridgeConfig config = configuredBridge(VALID_KEY, "test_bot");
        BridgeAuthenticationFilter filter = new BridgeAuthenticationFilter(config, mapper, tp);

        // Non-bridge path bypasses filter
        MockHttpServletRequest normalReq = new MockHttpServletRequest("GET", "/api/messages");
        MockHttpServletResponse normalRes = new MockHttpServletResponse();
        MockFilterChain normalChain = new MockFilterChain();
        filter.doFilter(normalReq, normalRes, normalChain);
        assertThat(normalChain.getRequest()).isNotNull();

        // Valid key grants ROLE_BRIDGE and does not count against failure bucket
        for (int i = 0; i < BridgeAuthenticationFilter.MAX_FAILED_ATTEMPTS_PER_MINUTE + 5; i++) {
            MockHttpServletRequest okReq = new MockHttpServletRequest("POST", "/api/messages/bridge/claim");
            okReq.setRemoteAddr("198.51.100.1");
            okReq.addHeader("X-Chat-Key", VALID_KEY);
            MockHttpServletResponse okRes = new MockHttpServletResponse();
            MockFilterChain okChain = new MockFilterChain();
            filter.doFilter(okReq, okRes, okChain);
            assertThat(okChain.getRequest()).isNotNull();
            assertThat(SecurityContextHolder.getContext().getAuthentication().getAuthorities())
                    .extracting("authority").containsExactly("ROLE_BRIDGE");
            SecurityContextHolder.clearContext();
        }

        // Invalid key returns 403 up to MAX_FAILED_ATTEMPTS_PER_MINUTE, then 429 with Retry-After
        for (int i = 1; i <= BridgeAuthenticationFilter.MAX_FAILED_ATTEMPTS_PER_MINUTE; i++) {
            MockHttpServletRequest badReq = new MockHttpServletRequest("POST", "/api/messages/bridge/claim");
            badReq.setRemoteAddr("198.51.100.2");
            badReq.addHeader("X-Chat-Key", "wrong-key");
            MockHttpServletResponse badRes = new MockHttpServletResponse();
            MockFilterChain badChain = new MockFilterChain();
            filter.doFilter(badReq, badRes, badChain);
            assertThat(badChain.getRequest()).isNull();
            assertThat(badRes.getStatus()).isEqualTo(403);
        }

        MockHttpServletRequest limitedReq = new MockHttpServletRequest("POST", "/api/messages/bridge/claim");
        limitedReq.setRemoteAddr("198.51.100.2");
        limitedReq.addHeader("X-Chat-Key", "wrong-key");
        MockHttpServletResponse limitedRes = new MockHttpServletResponse();
        filter.doFilter(limitedReq, limitedRes, new MockFilterChain());
        assertThat(limitedRes.getStatus()).isEqualTo(429);
        assertThat(limitedRes.getHeader("Retry-After")).isEqualTo("60");
    }

    @Test
    void chatEventsEnforcesPerUserLimitsAndSupportsStaffOnlyEvents() {
        ChatEvents events = new ChatEvents();
        try {
            UUID userId = UUID.randomUUID();
            List<SseEmitter> emitters = new ArrayList<>();
            for (int i = 0; i < ChatEvents.MAX_SUBSCRIPTIONS_PER_USER + 3; i++) {
                emitters.add(events.subscribe(userId, false, null));
            }
            assertThat(events.activeSubscriberCount()).isEqualTo(ChatEvents.MAX_SUBSCRIPTIONS_PER_USER);
            events.staffOnly(new ChatEvents.StaffOnly(userId));
            events.broadcast(new ChatEvents.Broadcast(Set.of(userId)));
            events.changed(new ChatEvents.Changed(userId, UUID.randomUUID()));
            events.keepAlive();
            assertThat(emitters).hasSize(ChatEvents.MAX_SUBSCRIPTIONS_PER_USER + 3);
        } finally {
            events.shutdown();
        }
    }

    @Test
    void botServerHandlesNullUsernameCachesReadyAndRedactsAudit() throws Exception {
        AtomicInteger getCalls = new AtomicInteger();
        AtomicReference<String> responseBody = new AtomicReference<>("{\"username\":null,\"connected\":true,\"paused\":false}");
        AtomicInteger responseStatus = new AtomicInteger(200);

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/settings", exchange -> {
            if ("GET".equals(exchange.getRequestMethod())) {
                getCalls.incrementAndGet();
            }
            byte[] bytes = responseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(responseStatus.get(), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
            BridgeConfig config = configuredBridge(VALID_KEY, "test_bot");
            AuditService audit = mock(AuditService.class);
            BotServer bot = new BotServer(config, audit, true, VALID_KEY, baseUrl);

            // Null username in response must not throw NPE
            assertThat(bot.ready()).isFalse();
            // Second call hits 3s cache
            assertThat(bot.ready()).isFalse();
            assertThat(getCalls.get()).isEqualTo(1);

            User admin = User.builder()
                    .id(UUID.randomUUID())
                    .username("admin")
                    .email("admin@test.invalid")
                    .passwordHash("hash")
                    .role(Role.ADMIN)
                    .status(UserStatus.ACTIVE)
                    .build();

            // 413 response returns localized message and invalidates cache
            responseStatus.set(413);
            var tooLarge = bot.update(admin, new BotServer.Input("proxy", "https", "1.1.1.1", 443, "secret-login", "secret-pass", "", "secret-token", "https://ctf.example.edu"));
            assertThat(tooLarge.status().error()).contains("Слишком большой запрос");
            verify(audit).logEvent(
                    eq(admin.getId()),
                    eq("admin"),
                    eq("ADMIN"),
                    eq("CHAT_BOT_SETTINGS_UPDATE"),
                    eq("telegram-bot"),
                    eq(null),
                    contains("action=proxy"),
                    eq(null)
            );
            verify(audit).logEvent(
                    any(), any(), any(), any(), any(), any(),
                    org.mockito.ArgumentMatchers.argThat(details ->
                            !details.contains("secret-login")
                                    && !details.contains("secret-pass")
                                    && !details.contains("secret-token")),
                    any()
            );

            // Valid status after update invalidates cache and succeeds
            responseStatus.set(200);
            responseBody.set("{\"username\":\"TEST_BOT\",\"connected\":true,\"paused\":false}");
            assertThat(bot.ready()).isTrue();
            assertThat(getCalls.get()).isEqualTo(2);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void botServerSupportsZeroConfigAutoDiscoveredUsernameAndPlatformUrl() throws Exception {
        AtomicReference<String> responseBody = new AtomicReference<>("{\"username\":\"\",\"usernamePinned\":false,\"direct\":true,\"platformUrl\":\"https://ctf.example.edu\",\"connected\":false,\"paused\":false}");
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/settings", exchange -> {
            byte[] bytes = responseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
            BridgeConfig config = configuredBridge(VALID_KEY, "");
            ReflectionTestUtils.setField(config, "managed", true);
            AuditService audit = mock(AuditService.class);
            BotServer bot = new BotServer(config, audit, true, VALID_KEY, baseUrl);

            // Before token is connected, empty username is valid in response and ready() is false
            assertThat(bot.settings().status().username()).isEmpty();
            assertThat(bot.ready()).isFalse();

            // Once bot connects and returns auto-discovered username, invalidate cache via update()
            responseBody.set("{\"username\":\"auto_teacher_bot\",\"usernamePinned\":false,\"direct\":true,\"platformUrl\":\"https://ctf.example.edu\",\"connected\":true,\"paused\":false}");
            User admin = User.builder().id(UUID.randomUUID()).username("admin").email("a@t.invalid").passwordHash("h").role(Role.ADMIN).status(UserStatus.ACTIVE).build();
            bot.update(admin, new BotServer.Input("platform", null, null, null, null, null, null, null, "https://ctf.example.edu"));
            assertThat(bot.ready()).isTrue();
            assertThat(bot.botUsername()).isEqualTo("auto_teacher_bot");
            verify(audit).logEvent(
                    eq(admin.getId()), eq("admin"), eq("ADMIN"), eq("CHAT_BOT_SETTINGS_UPDATE"),
                    eq("telegram-bot"), eq(null), contains("platformUrl=https://ctf.example.edu"), eq(null)
            );
        } finally {
            server.stop(0);
        }
    }

    @Test
    void instructorCannotPreviewOrClearAllChatHistory() {
        ChatHistoryController controller = new ChatHistoryController(
                mock(ChatService.class),
                mock(JdbcClient.class),
                event -> {},
                mock(AuditService.class)
        );
        User instructor = User.builder()
                .id(UUID.randomUUID())
                .username("inst")
                .email("inst@test.invalid")
                .passwordHash("hash")
                .role(Role.INSTRUCTOR)
                .status(UserStatus.ACTIVE)
                .build();
        var allTarget = new ChatHistoryController.Target(ChatHistoryController.Scope.ALL, null);

        assertThatThrownBy(() -> controller.preview(instructor, allTarget))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> controller.clear(instructor, new ChatHistoryController.Clear(allTarget, 10, 5, "УДАЛИТЬ")))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void chatEventsDispatchesNotificationsOnlyToTargetUsers() throws Exception {
        ChatEvents events = new ChatEvents();
        UUID targetUser = UUID.randomUUID();
        UUID otherUser = UUID.randomUUID();

        AtomicReference<String> targetReceived = new AtomicReference<>();
        AtomicReference<String> otherReceived = new AtomicReference<>();

        SseEmitter targetEmitter = new SseEmitter(60_000L) {
            @Override
            public void send(SseEventBuilder builder) {
                targetReceived.set(builder.build().stream()
                        .map(d -> String.valueOf(d.getData()))
                        .reduce("", String::concat));
            }
        };
        SseEmitter otherEmitter = new SseEmitter(60_000L) {
            @Override
            public void send(SseEventBuilder builder) {
                otherReceived.set(builder.build().stream()
                        .map(d -> String.valueOf(d.getData()))
                        .reduce("", String::concat));
            }
        };

        @SuppressWarnings("unchecked")
        List<Object> subscribers = (List<Object>) ReflectionTestUtils.getField(events, "subscribers");
        Class<?> subClass = Class.forName("com.arcx.ctfplatform.messaging.ChatEvents$Subscriber");
        var ctor = subClass.getDeclaredConstructor(
                SseEmitter.class, UUID.class, boolean.class, java.util.concurrent.locks.ReentrantLock.class
        );
        ctor.setAccessible(true);
        subscribers.add(ctor.newInstance(targetEmitter, targetUser, false, new java.util.concurrent.locks.ReentrantLock()));
        subscribers.add(ctor.newInstance(otherEmitter, otherUser, false, new java.util.concurrent.locks.ReentrantLock()));

        events.notificationsUpdated(new NotificationsPersistedEvent(Set.of(targetUser), false));
        long deadline = System.currentTimeMillis() + 2000;
        while (targetReceived.get() == null && System.currentTimeMillis() < deadline) {
            Thread.sleep(10);
        }
        events.shutdown();

        assertThat(targetReceived.get()).isNotNull().contains("notifications");
        assertThat(otherReceived.get()).isNull();
    }
}
