package com.arcx.ctfplatform.auth.controller;

import com.arcx.ctfplatform.auth.dto.AuthResponse;
import com.arcx.ctfplatform.auth.dto.LoginRequest;
import com.arcx.ctfplatform.auth.dto.RegisterRequest;
import com.arcx.ctfplatform.auth.entity.RefreshTokenRevokeReason;
import com.arcx.ctfplatform.auth.service.AuthService;
import com.arcx.ctfplatform.auth.service.RefreshTokenService;
import com.arcx.ctfplatform.common.response.ApiErrorResponse;
import com.arcx.ctfplatform.common.security.AuthCookieService;
import com.arcx.ctfplatform.common.security.JwtService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthControllerRefreshTest {

    private static final long ACCESS_TTL_MILLIS = 1_800_000L;
    private static final long REFRESH_TTL_MILLIS = 2_592_000_000L;
    private static final Instant FIXED_NOW = Instant.parse("2026-12-19T12:00:00Z");

    @Mock
    private AuthService authService;

    @Mock
    private RefreshTokenService refreshTokenService;

    @Mock
    private JwtService jwtService;

    private AuthCookieService authCookieService;
    private AuthController authController;
    private User user;

    @BeforeEach
    void setUp() {
        authCookieService = new AuthCookieService(false, ACCESS_TTL_MILLIS, REFRESH_TTL_MILLIS);
        TimeProvider timeProvider = new TimeProvider(Clock.fixed(FIXED_NOW, ZoneOffset.UTC));
        authController = new AuthController(authService, authCookieService, refreshTokenService, jwtService, timeProvider);
        user = User.builder()
                .id(UUID.randomUUID())
                .email("student@ctf.local")
                .username("student")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
    }

    @Test
    void refresh_rotatedKeepsExistingCsrfCookieAndSetsNewRefreshCookie() {
        when(jwtService.getAccessTokenTtl()).thenReturn(ACCESS_TTL_MILLIS);
        when(refreshTokenService.rotate("old-refresh")).thenReturn(
                new RefreshTokenService.RotationResult(
                        RefreshTokenService.RotationStatus.ROTATED,
                        "new-access-jwt",
                        "new-refresh-token",
                        user
                )
        );

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/refresh");
        request.setCookies(
                new Cookie(AuthCookieService.REFRESH_COOKIE, "old-refresh"),
                new Cookie(AuthCookieService.CSRF_COOKIE, "existing-csrf")
        );
        MockHttpServletResponse response = new MockHttpServletResponse();

        ResponseEntity<?> entity = authController.refresh(request, response);

        assertThat(entity.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(entity.getBody()).isInstanceOf(AuthResponse.class);
        AuthResponse body = (AuthResponse) entity.getBody();
        assertThat(body.accessToken()).isEmpty();
        assertThat(body.tokenType()).isEqualTo("Bearer");
        assertThat(body.expiresInMillis()).isEqualTo(ACCESS_TTL_MILLIS);
        assertThat(body.userId()).isEqualTo(user.getId());
        assertThat(body.email()).isEqualTo(user.getEmail());
        assertThat(body.role()).isEqualTo(user.getRole());
        assertThat(body.csrfToken()).isEqualTo("existing-csrf");

        List<String> setCookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(4);
        assertThat(setCookies.get(0))
                .contains("ctf_access_token=new-access-jwt")
                .contains("HttpOnly")
                .contains("Path=/;")
                .contains("Max-Age=1800");
        assertThat(setCookies.get(1))
                .contains("ctf_refresh_token=new-refresh-token")
                .contains("HttpOnly")
                .contains("Path=/api/auth")
                .contains("Max-Age=2592000");
        assertThat(setCookies.get(2))
                .contains("ctf_csrf=existing-csrf")
                .doesNotContain("HttpOnly")
                .contains("Path=/;")
                .contains("Max-Age=2592000");
        assertThat(setCookies.get(3))
                .contains("ctf_session=1")
                .doesNotContain("HttpOnly")
                .contains("Path=/;")
                .contains("Max-Age=2592000");
    }

    @Test
    void refresh_rotatedWithoutExistingCsrfCookieIssuesFallbackCsrf() {
        when(jwtService.getAccessTokenTtl()).thenReturn(ACCESS_TTL_MILLIS);
        when(refreshTokenService.rotate("old-refresh")).thenReturn(
                new RefreshTokenService.RotationResult(
                        RefreshTokenService.RotationStatus.ROTATED,
                        "new-access-jwt",
                        "new-refresh-token",
                        user
                )
        );

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/refresh");
        request.setCookies(new Cookie(AuthCookieService.REFRESH_COOKIE, "old-refresh"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        ResponseEntity<?> entity = authController.refresh(request, response);

        assertThat(entity.getStatusCode()).isEqualTo(HttpStatus.OK);
        AuthResponse body = (AuthResponse) entity.getBody();
        assertThat(body).isNotNull();
        assertThat(body.csrfToken()).isNotBlank();
        assertThat(body.accessToken()).isEmpty();

        List<String> setCookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(4);
        assertThat(setCookies.get(1)).contains("ctf_refresh_token=new-refresh-token").contains("Path=/api/auth");
        assertThat(setCookies.get(2)).contains("ctf_csrf=" + body.csrfToken()).contains("Max-Age=2592000");
    }

    @Test
    void refresh_graceHitDoesNotOverwriteRefreshCookieAndKeepsCsrf() {
        when(jwtService.getAccessTokenTtl()).thenReturn(ACCESS_TTL_MILLIS);
        when(refreshTokenService.rotate("old-refresh")).thenReturn(
                new RefreshTokenService.RotationResult(
                        RefreshTokenService.RotationStatus.GRACE_HIT,
                        "grace-access-jwt",
                        null,
                        user
                )
        );

        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/refresh");
        request.setCookies(
                new Cookie(AuthCookieService.REFRESH_COOKIE, "old-refresh"),
                new Cookie(AuthCookieService.CSRF_COOKIE, "existing-csrf")
        );
        MockHttpServletResponse response = new MockHttpServletResponse();

        ResponseEntity<?> entity = authController.refresh(request, response);

        assertThat(entity.getStatusCode()).isEqualTo(HttpStatus.OK);
        AuthResponse body = (AuthResponse) entity.getBody();
        assertThat(body).isNotNull();
        assertThat(body.accessToken()).isEmpty();
        assertThat(body.csrfToken()).isEqualTo("existing-csrf");

        List<String> setCookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(3);
        assertThat(setCookies).noneMatch(header -> header.contains(AuthCookieService.REFRESH_COOKIE + "="));
        assertThat(setCookies.get(0)).contains("ctf_access_token=grace-access-jwt").contains("Max-Age=1800");
        assertThat(setCookies.get(1)).contains("ctf_csrf=existing-csrf").contains("Max-Age=2592000");
        assertThat(setCookies.get(2)).contains("ctf_session=1").contains("Max-Age=2592000");
    }

    @Test
    void refresh_invalidOrMissingCookieReturns401AndClearsAllFourCookies() {
        when(refreshTokenService.rotate("revoked-refresh")).thenReturn(
                new RefreshTokenService.RotationResult(
                        RefreshTokenService.RotationStatus.INVALID,
                        null,
                        null,
                        null
                )
        );
        when(refreshTokenService.rotate(null)).thenReturn(
                new RefreshTokenService.RotationResult(
                        RefreshTokenService.RotationStatus.INVALID,
                        null,
                        null,
                        null
                )
        );

        MockHttpServletRequest invalidReq = new MockHttpServletRequest("POST", "/api/auth/refresh");
        invalidReq.setCookies(new Cookie(AuthCookieService.REFRESH_COOKIE, "revoked-refresh"));
        MockHttpServletResponse invalidResp = new MockHttpServletResponse();

        ResponseEntity<?> invalidEntity = authController.refresh(invalidReq, invalidResp);
        assertUnauthorizedAndCleared(invalidEntity, invalidResp);

        MockHttpServletRequest missingReq = new MockHttpServletRequest("POST", "/api/auth/refresh");
        MockHttpServletResponse missingResp = new MockHttpServletResponse();

        ResponseEntity<?> missingEntity = authController.refresh(missingReq, missingResp);
        assertUnauthorizedAndCleared(missingEntity, missingResp);
    }

    @Test
    void logout_revokesFamilyAndClearsAllFourCookiesEvenWhenCookieMissing() {
        MockHttpServletRequest withCookieReq = new MockHttpServletRequest("POST", "/api/auth/logout");
        withCookieReq.setCookies(new Cookie(AuthCookieService.REFRESH_COOKIE, "active-refresh"));
        MockHttpServletResponse withCookieResp = new MockHttpServletResponse();

        ResponseEntity<Void> resp1 = authController.logout(withCookieReq, withCookieResp);

        assertThat(resp1.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(refreshTokenService).revokeByRawToken("active-refresh", RefreshTokenRevokeReason.LOGOUT);
        assertAllFourCleared(withCookieResp);

        MockHttpServletRequest missingCookieReq = new MockHttpServletRequest("POST", "/api/auth/logout");
        MockHttpServletResponse missingCookieResp = new MockHttpServletResponse();

        ResponseEntity<Void> resp2 = authController.logout(missingCookieReq, missingCookieResp);

        assertThat(resp2.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        verify(refreshTokenService, never()).revokeByRawToken(null, RefreshTokenRevokeReason.LOGOUT);
        assertAllFourCleared(missingCookieResp);
    }

    @Test
    void loginAndRegister_issueAllFourCookiesAndOmitAccessToken() {
        AuthResponse authResult = new AuthResponse(
                "issued-access-jwt",
                "Bearer",
                ACCESS_TTL_MILLIS,
                user.getId(),
                user.getEmail(),
                user.getRole()
        );
        when(authService.login(any(LoginRequest.class))).thenReturn(authResult);
        when(authService.register(any(RegisterRequest.class))).thenReturn(authResult);
        when(refreshTokenService.issueRefreshToken(any(User.class))).thenReturn("issued-refresh-token");

        MockHttpServletResponse loginResp = new MockHttpServletResponse();
        ResponseEntity<AuthResponse> loginEntity = authController.login(
                new LoginRequest("student@ctf.local", "password"),
                loginResp
        );
        assertThat(loginEntity.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(loginEntity.getBody()).isNotNull();
        assertThat(loginEntity.getBody().accessToken()).isEmpty();
        assertThat(loginEntity.getBody().csrfToken()).isNotBlank();
        assertThat(loginResp.getHeaders(HttpHeaders.SET_COOKIE)).hasSize(4);
        assertThat(loginResp.getHeaders(HttpHeaders.SET_COOKIE).get(1))
                .contains("ctf_refresh_token=issued-refresh-token")
                .contains("HttpOnly")
                .contains("Path=/api/auth")
                .contains("Max-Age=2592000");

        MockHttpServletResponse registerResp = new MockHttpServletResponse();
        ResponseEntity<AuthResponse> registerEntity = authController.register(
                new RegisterRequest("student@ctf.local", "password", "STU-0001", "student"),
                registerResp
        );
        assertThat(registerEntity.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(registerEntity.getBody()).isNotNull();
        assertThat(registerEntity.getBody().accessToken()).isEmpty();
        assertThat(registerEntity.getBody().csrfToken()).isNotBlank();
        assertThat(registerResp.getHeaders(HttpHeaders.SET_COOKIE)).hasSize(4);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(refreshTokenService, org.mockito.Mockito.times(2)).issueRefreshToken(userCaptor.capture());
        assertThat(userCaptor.getAllValues()).allSatisfy(captured -> assertThat(captured.getId()).isEqualTo(user.getId()));
    }

    private void assertUnauthorizedAndCleared(ResponseEntity<?> entity, MockHttpServletResponse response) {
        assertThat(entity.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(entity.getBody()).isInstanceOf(ApiErrorResponse.class);
        ApiErrorResponse error = (ApiErrorResponse) entity.getBody();
        assertThat(error.getTimestamp()).isEqualTo(FIXED_NOW);
        assertThat(error.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED.value());
        assertThat(error.getError()).isEqualTo(HttpStatus.UNAUTHORIZED.getReasonPhrase());
        assertThat(error.getMessage()).isNotBlank();
        assertThat(error.getPath()).isEqualTo("/api/auth/refresh");
        assertAllFourCleared(response);
    }

    private void assertAllFourCleared(MockHttpServletResponse response) {
        List<String> setCookies = response.getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).hasSize(4);
        assertThat(setCookies.get(0)).contains("ctf_access_token=").contains("Path=/;").contains("Max-Age=0");
        assertThat(setCookies.get(1)).contains("ctf_refresh_token=").contains("Path=/api/auth").contains("Max-Age=0");
        assertThat(setCookies.get(2)).contains("ctf_csrf=").contains("Path=/;").contains("Max-Age=0");
        assertThat(setCookies.get(3)).contains("ctf_session=").contains("Path=/;").contains("Max-Age=0");
    }
}
