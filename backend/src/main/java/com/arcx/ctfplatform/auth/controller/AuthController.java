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
import com.arcx.ctfplatform.users.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

  private final AuthService authService;
  private final AuthCookieService authCookieService;
  private final RefreshTokenService refreshTokenService;
  private final JwtService jwtService;
  private final TimeProvider timeProvider;

  @PostMapping("/register")
  public ResponseEntity<AuthResponse> register(
          @Valid @RequestBody RegisterRequest request,
          HttpServletResponse response
  ) {
    return ResponseEntity.status(HttpStatus.CREATED).body(issueSession(authService.register(request), response));
  }

  @PostMapping("/login")
  public ResponseEntity<AuthResponse> login(
          @Valid @RequestBody LoginRequest request,
          HttpServletResponse response
  ) {
    return ResponseEntity.ok(issueSession(authService.login(request), response));
  }

  @PostMapping("/refresh")
  public ResponseEntity<?> refresh(HttpServletRequest request, HttpServletResponse response) {
    String rawRefresh = authCookieService.readCookie(request, AuthCookieService.REFRESH_COOKIE).orElse(null);
    RefreshTokenService.RotationResult result = refreshTokenService.rotate(rawRefresh);
    if (result == null
            || result.status() == RefreshTokenService.RotationStatus.INVALID
            || result.user() == null) {
      authCookieService.clearSessionCookies(response);
      ApiErrorResponse error = ApiErrorResponse.builder()
              .timestamp(timeProvider.now())
              .status(HttpStatus.UNAUTHORIZED.value())
              .error(HttpStatus.UNAUTHORIZED.getReasonPhrase())
              .message("Сессия истекла или недействительна")
              .path(request.getRequestURI())
              .build();
      return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error);
    }

    String csrf = authCookieService.readCookie(request, AuthCookieService.CSRF_COOKIE)
            .orElseGet(authCookieService::issueCsrfToken);
    String refreshTokenToWrite = result.status() == RefreshTokenService.RotationStatus.ROTATED
            ? result.refreshToken()
            : null;
    authCookieService.writeSessionCookies(response, result.accessToken(), refreshTokenToWrite, csrf);

    User user = result.user();
    AuthResponse body = new AuthResponse(
            "",
            "Bearer",
            jwtService.getAccessTokenTtl(),
            user.getId(),
            user.getEmail(),
            user.getRole(),
            csrf
    );
    return ResponseEntity.ok(body);
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
    authCookieService.readCookie(request, AuthCookieService.REFRESH_COOKIE)
            .ifPresent(rawRefresh -> refreshTokenService.revokeByRawToken(rawRefresh, RefreshTokenRevokeReason.LOGOUT));
    authCookieService.clearSessionCookies(response);
    return ResponseEntity.noContent().build();
  }

  private AuthResponse issueSession(AuthResponse body, HttpServletResponse response) {
    User tokenUser = User.builder()
            .id(body.userId())
            .email(body.email())
            .role(body.role())
            .build();
    String refreshToken = refreshTokenService.issueRefreshToken(tokenUser);
    String csrf = authCookieService.issueCsrfToken();
    authCookieService.writeSessionCookies(response, body.accessToken(), refreshToken, csrf);
    return body.withoutAccessToken(csrf);
  }
}
