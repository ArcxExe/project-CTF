package com.arcx.ctfplatform.common.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;

@Service
public class AuthCookieService {

    public static final String ACCESS_COOKIE = "ctf_access_token";
    public static final String REFRESH_COOKIE = "ctf_refresh_token";
    public static final String REFRESH_COOKIE_PATH = "/api/auth";
    public static final String CSRF_COOKIE = "ctf_csrf";
    public static final String SESSION_MARKER_COOKIE = "ctf_session";
    public static final String CSRF_HEADER = "X-CSRF-TOKEN";

    private static final long DEFAULT_REFRESH_TOKEN_TTL_MILLIS = 2_592_000_000L;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final boolean secureCookies;
    private final long accessTokenTtlMillis;
    private final long refreshTokenTtlMillis;

    public AuthCookieService(
            boolean secureCookies,
            long accessTokenTtlMillis
    ) {
        this(secureCookies, accessTokenTtlMillis, DEFAULT_REFRESH_TOKEN_TTL_MILLIS);
    }

    @Autowired
    public AuthCookieService(
            @Value("${app.security.cookie.secure:false}") boolean secureCookies,
            @Value("${app.security.jwt.access-token-ttl:3600000}") long accessTokenTtlMillis,
            @Value("${app.security.jwt.refresh-token-ttl:2592000000}") long refreshTokenTtlMillis
    ) {
        this.secureCookies = secureCookies;
        this.accessTokenTtlMillis = accessTokenTtlMillis;
        this.refreshTokenTtlMillis = refreshTokenTtlMillis;
    }

    public String issueCsrfToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public void writeSessionCookies(HttpServletResponse response, String jwt, String csrfToken) {
        writeSessionCookies(response, jwt, null, csrfToken);
    }

    public void writeSessionCookies(HttpServletResponse response, String jwt, String refreshToken, String csrfToken) {
        long accessMaxAgeSeconds = Math.max(1L, accessTokenTtlMillis / 1000L);
        long refreshMaxAgeSeconds = Math.max(1L, refreshTokenTtlMillis / 1000L);
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(ACCESS_COOKIE, jwt, accessMaxAgeSeconds, true, "/").toString());
        if (refreshToken != null && !refreshToken.isBlank()) {
            response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(REFRESH_COOKIE, refreshToken, refreshMaxAgeSeconds, true, REFRESH_COOKIE_PATH).toString());
        }
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(CSRF_COOKIE, csrfToken, refreshMaxAgeSeconds, false, "/").toString());
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(SESSION_MARKER_COOKIE, "1", refreshMaxAgeSeconds, false, "/").toString());
    }

    public void clearSessionCookies(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(ACCESS_COOKIE, "", 0, true, "/").toString());
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(REFRESH_COOKIE, "", 0, true, REFRESH_COOKIE_PATH).toString());
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(CSRF_COOKIE, "", 0, false, "/").toString());
        response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(SESSION_MARKER_COOKIE, "", 0, false, "/").toString());
    }

    public Optional<String> readCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return Optional.of(cookie.getValue());
            }
        }
        return Optional.empty();
    }

    public boolean isValidCsrf(HttpServletRequest request) {
        String header = request.getHeader(CSRF_HEADER);
        if (header == null || header.isBlank()) {
            return false;
        }
        return readCookie(request, CSRF_COOKIE)
                .map(cookie -> MessageDigest.isEqual(
                        header.getBytes(StandardCharsets.UTF_8),
                        cookie.getBytes(StandardCharsets.UTF_8)
                ))
                .orElse(false);
    }

    private ResponseCookie buildCookie(String name, String value, long maxAgeSeconds, boolean httpOnly, String path) {
        return ResponseCookie.from(name, value == null ? "" : value)
                .httpOnly(httpOnly)
                .secure(secureCookies)
                .sameSite("Lax")
                .path(path)
                .maxAge(Duration.ofSeconds(maxAgeSeconds))
                .build();
    }
}
