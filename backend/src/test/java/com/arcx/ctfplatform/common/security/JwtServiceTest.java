package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {

    private static final String VALID_BASE64_SECRET = Base64.getEncoder()
            .encodeToString("unit-test-secret-key-with-at-least-32-bytes!".getBytes(StandardCharsets.UTF_8));

    @Test
    @DisplayName("Issue #99: Fails fast on startup when JWT_SECRET is blank, invalid Base64, or shorter than 32 bytes")
    void failsFastOnInvalidOrShortSecret() {
        MockEnvironment env = new MockEnvironment().withProperty("spring.profiles.active", "dev");

        assertThatThrownBy(() -> new JwtService("   ", 3_600_000L, env))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET must not be blank");

        // Invalid standard Base64 characters ('_' / '-')
        assertThatThrownBy(() -> new JwtService("not_valid_standard-base64_key_with_underscores!!", 3_600_000L, env))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("valid standard Base64");

        // Valid Base64, but < 32 bytes ("ci-dummy-secret" -> 15 bytes)
        String shortSecret = Base64.getEncoder().encodeToString("ci-dummy-secret".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> new JwtService(shortSecret, 3_600_000L, env))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 bytes");
    }

    @Test
    @DisplayName("Issue #99: Rejects publicly known dev default secret when prod profile is active")
    void rejectsKnownDevSecretInProdProfile() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");

        assertThatThrownBy(() -> new JwtService(JwtService.KNOWN_DEV_SECRET, 3_600_000L, prodEnv))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("publicly known dev default");
    }

    @Test
    @DisplayName("Issue #96: Generates token keyed by immutable user UUID and rejects different user UUID")
    void generatesAndValidatesTokenByImmutableUserId() {
        MockEnvironment devEnv = new MockEnvironment();
        devEnv.setActiveProfiles("dev");
        JwtService jwtService = new JwtService(VALID_BASE64_SECRET, 3_600_000L, devEnv);

        UUID userAId = UUID.randomUUID();
        Instant passwordChangedAt = Instant.parse("2026-01-01T00:00:00Z");
        User userA = User.builder()
                .id(userAId)
                .email("usera@ctf.local")
                .username("shared_handle")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(passwordChangedAt)
                .build();

        User userB = User.builder()
                .id(UUID.randomUUID())
                .email("shared_handle")
                .username("other_handle")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(passwordChangedAt)
                .build();

        String token = jwtService.generateAccessToken(userA);

        assertThat(jwtService.extractUserId(token)).contains(userAId);
        assertThat(jwtService.extractUsername(token)).isEqualTo("shared_handle");
        assertThat(jwtService.isTokenValid(token, userA)).isTrue();
        assertThat(jwtService.isTokenValid(token, userB)).isFalse();
    }

    @Test
    @DisplayName("Rejects token after password change epoch moves forward")
    void rejectsStaleTokenAfterPasswordChange() {
        MockEnvironment devEnv = new MockEnvironment();
        devEnv.setActiveProfiles("dev");
        JwtService jwtService = new JwtService(VALID_BASE64_SECRET, 3_600_000L, devEnv);

        Instant initial = Instant.parse("2026-06-01T12:00:00Z");
        UUID userId = UUID.randomUUID();
        User beforeChange = User.builder()
                .id(userId)
                .email("user@ctf.local")
                .username("user")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(initial)
                .build();
        String token = jwtService.generateAccessToken(beforeChange);

        User afterChange = User.builder()
                .id(userId)
                .email("user@ctf.local")
                .username("user")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(initial.plusSeconds(60))
                .build();

        assertThat(jwtService.isTokenValid(token, afterChange)).isFalse();
    }

    @Test
    @DisplayName("Rejects legacy token missing pwdv claim when user has passwordChangedAt")
    void rejectsTokenMissingPwdvClaim() {
        MockEnvironment devEnv = new MockEnvironment();
        devEnv.setActiveProfiles("dev");
        JwtService jwtService = new JwtService(VALID_BASE64_SECRET, 3_600_000L, devEnv);

        UUID userId = UUID.randomUUID();
        User withoutPwdv = User.builder()
                .id(userId)
                .email("user@ctf.local")
                .username("user")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        String legacyToken = jwtService.generateAccessToken(withoutPwdv);

        User withPwdv = User.builder()
                .id(userId)
                .email("user@ctf.local")
                .username("user")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(Instant.parse("2026-06-01T12:00:00Z"))
                .build();

        assertThat(jwtService.isTokenValid(legacyToken, withPwdv)).isFalse();
    }
}
