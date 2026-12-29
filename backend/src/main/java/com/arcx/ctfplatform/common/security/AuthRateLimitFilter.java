package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.common.response.ApiErrorResponse;
import com.arcx.ctfplatform.common.time.TimeProvider;
import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
@RequiredArgsConstructor
public class AuthRateLimitFilter extends OncePerRequestFilter {

    static final int MAX_LOGIN_REQUESTS_PER_MINUTE = 10;
    static final int MAX_REGISTER_REQUESTS_PER_MINUTE = 5;
    static final int MAX_REFRESH_REQUESTS_PER_MINUTE = 60;
    private static final long WINDOW_SECONDS = 60L;
    private static final int MAX_TRACKED_KEYS = 4096;

    private final ObjectMapper objectMapper;
    private final TimeProvider timeProvider;

    private final ConcurrentHashMap<String, WindowCounter> counters = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (!"POST".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        int maxRequests;
        String bucketPrefix;
        if ("/api/auth/login".equals(uri)) {
            maxRequests = MAX_LOGIN_REQUESTS_PER_MINUTE;
            bucketPrefix = "login:";
        } else if ("/api/auth/register".equals(uri)) {
            maxRequests = MAX_REGISTER_REQUESTS_PER_MINUTE;
            bucketPrefix = "register:";
        } else if ("/api/auth/refresh".equals(uri)) {
            maxRequests = MAX_REFRESH_REQUESTS_PER_MINUTE;
            bucketPrefix = "refresh:";
        } else {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = resolveClientIp(request);
        long nowEpochSecond = Instant.now().getEpochSecond();
        long retryAfterSeconds = tryAcquireRemainingSeconds(bucketPrefix + clientIp, maxRequests, nowEpochSecond);
        if (retryAfterSeconds > 0L) {
            writeTooManyRequests(request, response, retryAfterSeconds);
            return;
        }

        filterChain.doFilter(request, response);
    }

    boolean tryAcquire(String key, int maxRequests, long nowEpochSecond) {
        return tryAcquireRemainingSeconds(key, maxRequests, nowEpochSecond) == 0L;
    }

    long tryAcquireRemainingSeconds(String key, int maxRequests, long nowEpochSecond) {
        if (counters.size() >= MAX_TRACKED_KEYS) {
            evictExpired(nowEpochSecond);
            if (counters.size() >= MAX_TRACKED_KEYS && !counters.containsKey(key)) {
                return WINDOW_SECONDS;
            }
        }
        WindowCounter updated = counters.compute(key, (k, existing) -> {
            if (existing == null || nowEpochSecond - existing.windowStartEpochSecond >= WINDOW_SECONDS) {
                return new WindowCounter(nowEpochSecond, new AtomicInteger(1));
            }
            existing.count.incrementAndGet();
            return existing;
        });
        if (updated.count.get() <= maxRequests) {
            return 0L;
        }
        return Math.max(1L, WINDOW_SECONDS - (nowEpochSecond - updated.windowStartEpochSecond));
    }

    private void evictExpired(long nowEpochSecond) {
        Iterator<Map.Entry<String, WindowCounter>> it = counters.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, WindowCounter> entry = it.next();
            if (nowEpochSecond - entry.getValue().windowStartEpochSecond >= WINDOW_SECONDS) {
                it.remove();
            }
        }
    }

    String resolveClientIp(HttpServletRequest request) {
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

    /**
     * Trust X-Forwarded-* / X-Real-IP only when the immediate peer is loopback or RFC1918
     * (Docker / local reverse proxy). Untrusted peers cannot spoof the rate-limit bucket.
     */
    static boolean isTrustedProxy(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        String ip = remoteAddr.trim();
        String lower = ip.toLowerCase(java.util.Locale.ROOT);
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

    private void writeTooManyRequests(
            HttpServletRequest request,
            HttpServletResponse response,
            long retryAfterSeconds
    ) throws IOException {
        long clampedRetry = Math.max(1L, retryAfterSeconds);
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(clampedRetry));
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        ApiErrorResponse body = ApiErrorResponse.builder()
                .timestamp(timeProvider.now())
                .status(HttpStatus.TOO_MANY_REQUESTS.value())
                .error(HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase())
                .message("Слишком много попыток аутентификации. Повторите запрос через " + clampedRetry + " сек.")
                .path(request.getRequestURI())
                .retryAfterSeconds(clampedRetry)
                .build();
        objectMapper.writeValue(response.getWriter(), body);
    }

    private record WindowCounter(long windowStartEpochSecond, AtomicInteger count) {}
}
