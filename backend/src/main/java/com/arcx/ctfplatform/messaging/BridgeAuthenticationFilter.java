package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.common.response.ApiErrorResponse;
import com.arcx.ctfplatform.common.time.TimeProvider;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
@RequiredArgsConstructor
public class BridgeAuthenticationFilter extends OncePerRequestFilter {
    static final String BRIDGE_PREFIX = "/api/messages/bridge/";
    static final String HEADER_CHAT_KEY = "X-Chat-Key";
    static final int MAX_FAILED_ATTEMPTS_PER_MINUTE = 20;
    private static final long WINDOW_SECONDS = 60L;
    private static final int MAX_TRACKED_KEYS = 4096;

    private final BridgeConfig bridgeConfig;
    private final ObjectMapper objectMapper;
    private final TimeProvider timeProvider;

    private final ConcurrentHashMap<String, WindowCounter> failedCounters = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && path != null && path.startsWith(contextPath)) {
            path = path.substring(contextPath.length());
        }
        if (path == null || !path.startsWith(BRIDGE_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = resolveClientIp(request);
        long nowEpochSecond = Instant.now().getEpochSecond();
        if (isRateLimited(clientIp, nowEpochSecond)) {
            writeError(request, response, HttpStatus.TOO_MANY_REQUESTS,
                    "Слишком много неверных попыток доступа. Повторите запрос через минуту", true);
            return;
        }

        String key = request.getHeader(HEADER_CHAT_KEY);
        if (bridgeConfig.isAuthenticated(key)) {
            var auth = new UsernamePasswordAuthenticationToken(
                    "telegram-bridge",
                    null,
                    List.of(new SimpleGrantedAuthority("ROLE_BRIDGE"))
            );
            SecurityContextHolder.getContext().setAuthentication(auth);
            filterChain.doFilter(request, response);
            return;
        }

        int failures = recordFailure(clientIp, nowEpochSecond);
        if (failures > MAX_FAILED_ATTEMPTS_PER_MINUTE) {
            writeError(request, response, HttpStatus.TOO_MANY_REQUESTS,
                    "Слишком много неверных попыток доступа. Повторите запрос через минуту", true);
            return;
        }
        writeError(request, response, HttpStatus.FORBIDDEN, "Доступ запрещён", false);
    }

    private boolean isRateLimited(String key, long nowEpochSecond) {
        WindowCounter existing = failedCounters.get(key);
        if (existing == null) {
            return false;
        }
        if (nowEpochSecond - existing.windowStartEpochSecond >= WINDOW_SECONDS) {
            return false;
        }
        return existing.count.get() >= MAX_FAILED_ATTEMPTS_PER_MINUTE;
    }

    private int recordFailure(String key, long nowEpochSecond) {
        if (failedCounters.size() >= MAX_TRACKED_KEYS) {
            evictExpired(nowEpochSecond);
            if (failedCounters.size() >= MAX_TRACKED_KEYS && !failedCounters.containsKey(key)) {
                return MAX_FAILED_ATTEMPTS_PER_MINUTE + 1;
            }
        }
        WindowCounter updated = failedCounters.compute(key, (k, existing) -> {
            if (existing == null || nowEpochSecond - existing.windowStartEpochSecond >= WINDOW_SECONDS) {
                return new WindowCounter(nowEpochSecond, new AtomicInteger(1));
            }
            existing.count.incrementAndGet();
            return existing;
        });
        return updated.count.get();
    }

    private void evictExpired(long nowEpochSecond) {
        Iterator<Map.Entry<String, WindowCounter>> it = failedCounters.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, WindowCounter> entry = it.next();
            if (nowEpochSecond - entry.getValue().windowStartEpochSecond >= WINDOW_SECONDS) {
                it.remove();
            }
        }
    }

    private String resolveClientIp(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        if (remoteAddr != null && !remoteAddr.isBlank() && isTrustedProxy(remoteAddr)) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank()) {
                return realIp.trim();
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                String[] parts = forwarded.split(",");
                for (int i = parts.length - 1; i >= 0; i--) {
                    String candidate = parts[i].trim();
                    if (!candidate.isEmpty()) {
                        return candidate;
                    }
                }
            }
        }
        return remoteAddr != null && !remoteAddr.isBlank() ? remoteAddr : "unknown";
    }

    private static boolean isTrustedProxy(String remoteAddr) {
        String ip = remoteAddr.trim();
        String lower = ip.toLowerCase(Locale.ROOT);
        if (lower.startsWith("::ffff:")) {
            ip = ip.substring(7);
        } else if (lower.startsWith("0:0:0:0:0:ffff:")) {
            ip = ip.substring(15);
        }
        if ("127.0.0.1".equals(ip) || "::1".equals(ip) || "0:0:0:0:0:0:0:1".equals(ip) || "localhost".equalsIgnoreCase(ip)) {
            return true;
        }
        if (ip.startsWith("10.") || ip.startsWith("192.168.")) {
            return true;
        }
        if (ip.startsWith("172.")) {
            String[] parts = ip.split("\\.");
            if (parts.length >= 2) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {
                    return false;
                }
            }
        }
        return false;
    }

    private void writeError(
            HttpServletRequest request,
            HttpServletResponse response,
            HttpStatus status,
            String message,
            boolean includeRetryAfter
    ) throws IOException {
        if (response.isCommitted()) {
            return;
        }
        response.setStatus(status.value());
        if (includeRetryAfter) {
            response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(WINDOW_SECONDS));
        }
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        ApiErrorResponse body = ApiErrorResponse.builder()
                .timestamp(timeProvider.now())
                .status(status.value())
                .error(status.getReasonPhrase())
                .message(message)
                .path(request.getRequestURI())
                .build();
        objectMapper.writeValue(response.getWriter(), body);
    }

    private record WindowCounter(long windowStartEpochSecond, AtomicInteger count) {}
}
