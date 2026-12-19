package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.common.response.ApiErrorResponse;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;

@Component
@RequiredArgsConstructor
public class CsrfProtectingFilter extends OncePerRequestFilter {

    private static final Set<String> SAFE_METHODS = Set.of(
            HttpMethod.GET.name(),
            HttpMethod.HEAD.name(),
            HttpMethod.OPTIONS.name(),
            HttpMethod.TRACE.name()
    );

    private final AuthCookieService authCookieService;
    private final ObjectMapper objectMapper;
    private final TimeProvider timeProvider;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String method = request.getMethod();
        if (method != null && SAFE_METHODS.contains(method.toUpperCase())) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = request.getRequestURI();
        // Login/register establish the session and cannot require a prior CSRF cookie; logout is idempotent.
        if ("/api/auth/login".equals(path) || "/api/auth/register".equals(path) || "/api/auth/logout".equals(path)) {
            filterChain.doFilter(request, response);
            return;
        }

        boolean hasAccessCookie = authCookieService.readCookie(request, AuthCookieService.ACCESS_COOKIE).isPresent();
        boolean hasRefreshCookie = "/api/auth/refresh".equals(path)
                && authCookieService.readCookie(request, AuthCookieService.REFRESH_COOKIE).isPresent();
        String authHeader = request.getHeader("Authorization");
        boolean hasBearer = authHeader != null && authHeader.startsWith("Bearer ");

        // Cookie-authenticated mutating requests must present a matching CSRF header.
        if ((hasAccessCookie || hasRefreshCookie) && !hasBearer && !authCookieService.isValidCsrf(request)) {
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            ApiErrorResponse body = ApiErrorResponse.builder()
                    .timestamp(timeProvider.now())
                    .status(HttpStatus.FORBIDDEN.value())
                    .error(HttpStatus.FORBIDDEN.getReasonPhrase())
                    .message("Некорректный CSRF-токен")
                    .path(request.getRequestURI())
                    .build();
            objectMapper.writeValue(response.getWriter(), body);
            return;
        }

        filterChain.doFilter(request, response);
    }
}
