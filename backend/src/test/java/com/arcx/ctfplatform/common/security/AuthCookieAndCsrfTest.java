package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.auth.service.AuthService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.users.controller.UserController;
import com.arcx.ctfplatform.users.dto.ChangePasswordRequest;
import com.arcx.ctfplatform.users.dto.UserResponse;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthCookieAndCsrfTest {

    private static final String TEST_SECRET = "Y3RmLXRlc3Qtc2VjcmV0LWtleS1hdC1sZWFzdC0zMi1ieXRlcy1sb25nIQ==";

    @Mock
    private CustomUserDetailsService userDetailsService;

    private AuthCookieService authCookieService;
    private CsrfProtectingFilter csrfFilter;
    private JwtService jwtService;
    private JwtAuthenticationFilter jwtFilter;
    private AuthRateLimitFilter rateLimitFilter;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        authCookieService = new AuthCookieService(false, 3_600_000L);
        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
        TimeProvider timeProvider = new TimeProvider(Clock.systemUTC());
        csrfFilter = new CsrfProtectingFilter(authCookieService, mapper, timeProvider);
        jwtService = new JwtService(TEST_SECRET, 3_600_000L, new StandardEnvironment());
        jwtFilter = new JwtAuthenticationFilter(jwtService, userDetailsService, null, authCookieService);
        rateLimitFilter = new AuthRateLimitFilter(mapper, timeProvider);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void writeAndClearSessionCookies() {
        MockHttpServletResponse response = new MockHttpServletResponse();
        String csrf = authCookieService.issueCsrfToken();
        authCookieService.writeSessionCookies(response, "jwt-token-val", csrf);

        List<String> setCookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(3);
        assertThat(setCookies.get(0)).contains("ctf_access_token=jwt-token-val").contains("HttpOnly").contains("SameSite=Lax");
        assertThat(setCookies.get(1)).contains("ctf_csrf=" + csrf).doesNotContain("HttpOnly");
        assertThat(setCookies.get(2)).contains("ctf_session=1").doesNotContain("HttpOnly");

        MockHttpServletResponse clearResp = new MockHttpServletResponse();
        authCookieService.clearSessionCookies(clearResp);
        List<String> cleared = clearResp.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(cleared).hasSize(3);
        assertThat(cleared).allSatisfy(header -> assertThat(header).contains("Max-Age=0"));
    }

    @Test
    void csrfFilterBlocksMissingOrMismatchedTokenForCookieAuth() throws Exception {
        MockHttpServletRequest missingCsrf = new MockHttpServletRequest("POST", "/api/challenges/1/submit");
        missingCsrf.setCookies(
                new Cookie(AuthCookieService.ACCESS_COOKIE, "jwt-123"),
                new Cookie(AuthCookieService.CSRF_COOKIE, "expected-csrf")
        );
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        csrfFilter.doFilter(missingCsrf, res1, new MockFilterChain());
        assertThat(res1.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());

        MockHttpServletRequest wrongCsrf = new MockHttpServletRequest("POST", "/api/challenges/1/submit");
        wrongCsrf.setCookies(
                new Cookie(AuthCookieService.ACCESS_COOKIE, "jwt-123"),
                new Cookie(AuthCookieService.CSRF_COOKIE, "expected-csrf")
        );
        wrongCsrf.addHeader(AuthCookieService.CSRF_HEADER, "wrong-csrf");
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        csrfFilter.doFilter(wrongCsrf, res2, new MockFilterChain());
        assertThat(res2.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());

        MockHttpServletRequest validCsrf = new MockHttpServletRequest("POST", "/api/challenges/1/submit");
        validCsrf.setCookies(
                new Cookie(AuthCookieService.ACCESS_COOKIE, "jwt-123"),
                new Cookie(AuthCookieService.CSRF_COOKIE, "expected-csrf")
        );
        validCsrf.addHeader(AuthCookieService.CSRF_HEADER, "expected-csrf");
        MockHttpServletResponse res3 = new MockHttpServletResponse();
        csrfFilter.doFilter(validCsrf, res3, new MockFilterChain());
        assertThat(res3.getStatus()).isEqualTo(HttpStatus.OK.value());

        MockHttpServletRequest bearerReq = new MockHttpServletRequest("POST", "/api/challenges/1/submit");
        bearerReq.addHeader(HttpHeaders.AUTHORIZATION, "Bearer jwt-123");
        MockHttpServletResponse res4 = new MockHttpServletResponse();
        csrfFilter.doFilter(bearerReq, res4, new MockFilterChain());
        assertThat(res4.getStatus()).isEqualTo(HttpStatus.OK.value());
    }

    @Test
    void jwtFilterAuthenticatesFromHttpOnlyCookie() throws Exception {
        UUID userId = UUID.randomUUID();
        User student = User.builder()
                .id(userId)
                .username("cookie-user")
                .email("cookie@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        String jwt = jwtService.generateAccessToken(student);
        when(userDetailsService.loadUserById(userId)).thenReturn(student);

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/users/me");
        req.setCookies(new Cookie(AuthCookieService.ACCESS_COOKIE, jwt));

        jwtFilter.doFilter(req, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        assertThat(SecurityContextHolder.getContext().getAuthentication().getPrincipal()).isEqualTo(student);
    }

    @Test
    void trustedProxyResolutionIgnoresUntrustedPeersAndUsesRightmostForwardedIp() {
        assertThat(AuthRateLimitFilter.isTrustedProxy("127.0.0.1")).isTrue();
        assertThat(AuthRateLimitFilter.isTrustedProxy("::ffff:172.18.0.5")).isTrue();
        assertThat(AuthRateLimitFilter.isTrustedProxy("192.168.1.10")).isTrue();
        assertThat(AuthRateLimitFilter.isTrustedProxy("172.32.0.1")).isFalse();
        assertThat(AuthRateLimitFilter.isTrustedProxy("8.8.8.8")).isFalse();

        MockHttpServletRequest untrusted = new MockHttpServletRequest("POST", "/api/auth/login");
        untrusted.setRemoteAddr("198.51.100.25");
        untrusted.addHeader("X-Real-IP", "10.0.0.1");
        assertThat(rateLimitFilter.resolveClientIp(untrusted)).isEqualTo("198.51.100.25");

        MockHttpServletRequest trustedXff = new MockHttpServletRequest("POST", "/api/auth/login");
        trustedXff.setRemoteAddr("172.18.0.2");
        trustedXff.addHeader("X-Forwarded-For", "1.1.1.1, 203.0.113.99");
        assertThat(rateLimitFilter.resolveClientIp(trustedXff)).isEqualTo("203.0.113.99");

        MockHttpServletRequest trustedRealIp = new MockHttpServletRequest("POST", "/api/auth/login");
        trustedRealIp.setRemoteAddr("::ffff:127.0.0.1");
        trustedRealIp.addHeader("X-Real-IP", "203.0.113.42");
        assertThat(rateLimitFilter.resolveClientIp(trustedRealIp)).isEqualTo("203.0.113.42");
    }

    @Test
    void changeMyPasswordRotatesSessionCookiesAndInvalidatesPreviousJwt() throws Exception {
        UUID userId = UUID.randomUUID();
        Instant initialChangedAt = Instant.parse("2026-01-01T00:00:00Z");
        User beforeChange = User.builder()
                .id(userId)
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(initialChangedAt)
                .build();
        User afterChange = User.builder()
                .id(userId)
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(initialChangedAt.plusSeconds(10))
                .build();

        String oldJwt = jwtService.generateAccessToken(beforeChange);

        AuthService authService = mock(AuthService.class);
        @SuppressWarnings("unchecked")
        IMapping<User, UserResponse> userMapper = mock(IMapping.class);
        ChangePasswordRequest req = new ChangePasswordRequest("oldPass123", "newPass1234");
        when(authService.changePassword(beforeChange, req)).thenReturn(afterChange);

        UserController controller = new UserController(userMapper, authService, jwtService, authCookieService);
        MockHttpServletResponse controllerResp = new MockHttpServletResponse();
        controller.changeMyPassword(beforeChange, req, controllerResp);

        List<String> setCookies = controllerResp.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(3);
        String newJwt = controllerResp.getCookie(AuthCookieService.ACCESS_COOKIE).getValue();
        assertThat(newJwt).isNotBlank().isNotEqualTo(oldJwt);

        when(userDetailsService.loadUserById(userId)).thenReturn(afterChange);

        MockHttpServletRequest oldCookieReq = new MockHttpServletRequest("GET", "/api/users/me");
        oldCookieReq.setCookies(new Cookie(AuthCookieService.ACCESS_COOKIE, oldJwt));
        jwtFilter.doFilter(oldCookieReq, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        MockHttpServletRequest newCookieReq = new MockHttpServletRequest("GET", "/api/users/me");
        newCookieReq.setCookies(new Cookie(AuthCookieService.ACCESS_COOKIE, newJwt));
        jwtFilter.doFilter(newCookieReq, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        assertThat(SecurityContextHolder.getContext().getAuthentication().getPrincipal()).isEqualTo(afterChange);
    }
}
