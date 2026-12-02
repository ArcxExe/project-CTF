package com.arcx.ctfplatform.users.controller;

import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.auth.service.AuthService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.users.dto.AdminResetPasswordRequest;
import com.arcx.ctfplatform.users.dto.ChangePasswordRequest;
import com.arcx.ctfplatform.users.dto.UserResponse;
import com.arcx.ctfplatform.users.entity.User;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
public class UserController {

    private final IMapping<User, UserResponse> userMapper;
    private final AuthService authService;

    @GetMapping("/api/users/me")
    public ResponseEntity<UserResponse> getMe(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(userMapper.mapping(user));
    }

    @PostMapping("/api/users/me/password")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<Map<String, String>> changeMyPassword(
            @AuthenticationPrincipal User user,
            @Valid @RequestBody ChangePasswordRequest request
    ) {
        authService.changePassword(user, request);
        return ResponseEntity.ok(Map.of("message", "Пароль успешно изменён"));
    }

    @PostMapping("/api/admin/users/{userId}/reset-password")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, String>> adminResetPassword(
            @PathVariable UUID userId,
            @Valid @RequestBody AdminResetPasswordRequest request,
            @AuthenticationPrincipal User currentAdmin
    ) {
        authService.adminResetPassword(userId, request.newPassword(), currentAdmin);
        return ResponseEntity.ok(Map.of("message", "Пароль пользователя сброшен"));
    }
}
