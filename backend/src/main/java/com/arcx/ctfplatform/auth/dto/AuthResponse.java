package com.arcx.ctfplatform.auth.dto;

import com.arcx.ctfplatform.users.entity.Role;

import java.util.UUID;

public record AuthResponse(
        String accessToken,
        String tokenType,
        long expiresInMillis,
        UUID userId,
        String email,
        Role role,
        String csrfToken
) {
    public AuthResponse(
            String accessToken,
            String tokenType,
            long expiresInMillis,
            UUID userId,
            String email,
            Role role
    ) {
        this(accessToken, tokenType, expiresInMillis, userId, email, role, null);
    }

    public AuthResponse withoutAccessToken(String csrfToken) {
        return new AuthResponse(
                "",
                tokenType(),
                expiresInMillis(),
                userId(),
                email(),
                role(),
                csrfToken
        );
    }
}
