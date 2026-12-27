package com.arcx.ctfplatform.common.security;

import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String ATTR_TOKEN_EXPIRES_AT =
            JwtAuthenticationFilter.class.getName() + ".TOKEN_EXPIRES_AT";

    private final JwtService jwtService;
    private final CustomUserDetailsService userDetailsService;
    private final SseTicketService sseTicketService;
    private final AuthCookieService authCookieService;

    public JwtAuthenticationFilter(
            JwtService jwtService,
            CustomUserDetailsService userDetailsService
    ) {
        this(jwtService, userDetailsService, null, null);
    }

    public JwtAuthenticationFilter(
            JwtService jwtService,
            CustomUserDetailsService userDetailsService,
            SseTicketService sseTicketService
    ) {
        this(jwtService, userDetailsService, sseTicketService, null);
    }

    @Autowired
    public JwtAuthenticationFilter(
            JwtService jwtService,
            CustomUserDetailsService userDetailsService,
            @Autowired(required = false) SseTicketService sseTicketService,
            @Autowired(required = false) AuthCookieService authCookieService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.sseTicketService = sseTicketService;
        this.authCookieService = authCookieService;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
        String jwtToken = null;
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            jwtToken = authHeader.substring(7).trim();
        }
        if ((jwtToken == null || jwtToken.isEmpty()) && authCookieService != null) {
            jwtToken = authCookieService.readCookie(request, AuthCookieService.ACCESS_COOKIE).orElse(null);
        }

        if (jwtToken != null && !jwtToken.isEmpty()) {
            authenticateWithBearerJwt(request, jwtToken);
            filterChain.doFilter(request, response);
            return;
        }

        if (sseTicketService != null && isSseGetRequest(request)) {
            String rawTicket = extractQueryParam(request.getQueryString(), "ticket");
            if (rawTicket != null && !rawTicket.isBlank()) {
                authenticateWithSseTicket(request, rawTicket);
            }
        }

        filterChain.doFilter(request, response);
    }

    private void authenticateWithBearerJwt(HttpServletRequest request, String jwtToken) {
        try {
            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                Optional<UUID> userIdOpt = jwtService.extractUserId(jwtToken);
                UserDetails userDetails = null;
                if (userIdOpt.isPresent()) {
                    userDetails = userDetailsService.loadUserById(userIdOpt.get());
                } else {
                    String username = jwtService.extractUsername(jwtToken);
                    if (username != null) {
                        userDetails = userDetailsService.loadUserByUsername(username);
                    }
                }

                if (userDetails != null
                        && jwtService.isTokenValid(jwtToken, userDetails)
                        && userDetails.isEnabled()
                        && userDetails.isAccountNonLocked()) {
                    Instant expiresAt = jwtService.extractExpiration(jwtToken).orElse(null);
                    if (expiresAt != null) {
                        request.setAttribute(ATTR_TOKEN_EXPIRES_AT, expiresAt);
                    }
                    setAuthentication(request, userDetails);
                } else {
                    SecurityContextHolder.clearContext();
                }
            }
        } catch (JwtException | IllegalArgumentException | UsernameNotFoundException ignored) {
            SecurityContextHolder.clearContext();
        }
    }

    private void authenticateWithSseTicket(HttpServletRequest request, String rawTicket) {
        try {
            if (SecurityContextHolder.getContext().getAuthentication() != null) {
                return;
            }
            Optional<SseTicketService.SseTicket> consumedOpt = sseTicketService.consumeTicket(rawTicket);
            if (consumedOpt.isEmpty()) {
                SecurityContextHolder.clearContext();
                return;
            }
            SseTicketService.SseTicket consumed = consumedOpt.get();
            UserDetails userDetails = userDetailsService.loadUserById(consumed.userId());
            if (userDetails != null && userDetails.isEnabled() && userDetails.isAccountNonLocked()) {
                if (consumed.sessionExpiresAt() != null) {
                    request.setAttribute(ATTR_TOKEN_EXPIRES_AT, consumed.sessionExpiresAt());
                }
                setAuthentication(request, userDetails);
            } else {
                SecurityContextHolder.clearContext();
            }
        } catch (UsernameNotFoundException | IllegalArgumentException ignored) {
            SecurityContextHolder.clearContext();
        }
    }

    private void setAuthentication(HttpServletRequest request, UserDetails userDetails) {
        UsernamePasswordAuthenticationToken authenticationToken =
                new UsernamePasswordAuthenticationToken(
                        userDetails,
                        null,
                        userDetails.getAuthorities()
                );
        authenticationToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
        SecurityContextHolder.getContext().setAuthentication(authenticationToken);
    }

    private static boolean isSseGetRequest(HttpServletRequest request) {
        if (!"GET".equalsIgnoreCase(request.getMethod())) {
            return false;
        }
        String path = request.getServletPath();
        if (path == null || path.isEmpty()) {
            String uri = request.getRequestURI();
            String contextPath = request.getContextPath();
            path = (contextPath != null && !contextPath.isEmpty() && uri != null && uri.startsWith(contextPath))
                    ? uri.substring(contextPath.length())
                    : uri;
        }
        return "/api/leaderboard/live".equals(path) || "/api/leaderboard/events".equals(path)
                || "/api/messages/events".equals(path);
    }

    private static String extractQueryParam(String queryString, String paramName) {
        if (queryString == null || queryString.isEmpty()) {
            return null;
        }
        int start = 0;
        int len = queryString.length();
        while (start < len) {
            int amp = queryString.indexOf('&', start);
            int end = amp >= 0 ? amp : len;
            int eq = queryString.indexOf('=', start);
            if (eq > start && eq < end) {
                String rawKey = queryString.substring(start, eq);
                if (paramName.equals(rawKey)) {
                    String rawVal = queryString.substring(eq + 1, end);
                    try {
                        return URLDecoder.decode(rawVal, StandardCharsets.UTF_8);
                    } catch (IllegalArgumentException ex) {
                        return null;
                    }
                }
            }
            start = end + 1;
        }
        return null;
    }
}
