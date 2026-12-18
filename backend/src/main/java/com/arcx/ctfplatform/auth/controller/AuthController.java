package com.arcx.ctfplatform.auth.controller;

import com.arcx.ctfplatform.auth.dto.AuthResponse;
import com.arcx.ctfplatform.auth.dto.LoginRequest;
import com.arcx.ctfplatform.auth.dto.RegisterRequest;
import com.arcx.ctfplatform.auth.service.AuthService;
import com.arcx.ctfplatform.common.security.AuthCookieService;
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

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletResponse response) {
        authCookieService.clearSessionCookies(response);
        return ResponseEntity.noContent().build();
    }

    private AuthResponse issueSession(AuthResponse body, HttpServletResponse response) {
        String csrf = authCookieService.issueCsrfToken();
        authCookieService.writeSessionCookies(response, body.accessToken(), csrf);
        return body.withoutAccessToken(csrf);
    }
}
