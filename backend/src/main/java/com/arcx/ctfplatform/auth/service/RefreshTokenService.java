package com.arcx.ctfplatform.auth.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.auth.entity.RefreshToken;
import com.arcx.ctfplatform.auth.entity.RefreshTokenRevokeReason;
import com.arcx.ctfplatform.auth.repository.RefreshTokenRepository;
import com.arcx.ctfplatform.common.security.JwtService;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class RefreshTokenService {

    public enum RotationStatus {
        ROTATED,
        GRACE_HIT,
        INVALID
    }

    public record RotationResult(
            RotationStatus status,
            String accessToken,
            String refreshToken,
            User user
    ) {
    }

    private static final int TOKEN_BYTE_LENGTH = 32;
    private static final String REUSE_AUDIT_ACTION = "REFRESH_TOKEN_REUSE_DETECTED";
    private static final RotationResult INVALID_RESULT =
            new RotationResult(RotationStatus.INVALID, null, null, null);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Base64.Encoder BASE64_URL_ENCODER = Base64.getUrlEncoder().withoutPadding();

    private final RefreshTokenRepository refreshTokenRepository;
    private final UserRepository userRepository;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final long refreshTokenTtlMillis;
    private final long graceSeconds;
    private final Clock clock;

    @Autowired
    public RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            UserRepository userRepository,
            JwtService jwtService,
            @Autowired(required = false) AuditService auditService,
            @Value("${app.security.jwt.refresh-token-ttl:2592000000}") long refreshTokenTtlMillis,
            @Value("${app.security.jwt.refresh-reuse-grace-seconds:30}") long graceSeconds
    ) {
        this(
                refreshTokenRepository,
                userRepository,
                jwtService,
                auditService,
                refreshTokenTtlMillis,
                graceSeconds,
                Clock.systemUTC()
        );
    }

    RefreshTokenService(
            RefreshTokenRepository refreshTokenRepository,
            UserRepository userRepository,
            JwtService jwtService,
            AuditService auditService,
            long refreshTokenTtlMillis,
            long graceSeconds,
            Clock clock
    ) {
        if (refreshTokenTtlMillis <= 0) {
            throw new IllegalArgumentException("refreshTokenTtlMillis must be positive");
        }
        if (graceSeconds < 0) {
            throw new IllegalArgumentException("graceSeconds must not be negative");
        }
        this.refreshTokenRepository = refreshTokenRepository;
        this.userRepository = userRepository;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.refreshTokenTtlMillis = refreshTokenTtlMillis;
        this.graceSeconds = graceSeconds;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public String issueRefreshToken(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User with ID is required to issue a refresh token");
        }
        Instant now = nowMillis();
        Instant createdAt = now;
        if (user.getPasswordChangedAt() != null) {
            Instant pwdChangedMillis = user.getPasswordChangedAt().truncatedTo(ChronoUnit.MILLIS);
            if (now.isBefore(pwdChangedMillis)) {
                createdAt = pwdChangedMillis;
            }
        }
        String rawToken = generateRawToken();
        RefreshToken token = RefreshToken.builder()
                .userId(user.getId())
                .familyId(UUID.randomUUID())
                .tokenHash(hashToken(rawToken))
                .createdAt(createdAt)
                .expiresAt(createdAt.plusMillis(refreshTokenTtlMillis))
                .build();
        refreshTokenRepository.save(token);
        return rawToken;
    }

    @Transactional
    public RotationResult rotate(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return INVALID_RESULT;
        }
        String tokenHash = hashToken(rawRefreshToken);
        Optional<RefreshToken> tokenOpt = refreshTokenRepository.findByTokenHashForUpdate(tokenHash);
        if (tokenOpt.isEmpty()) {
            return INVALID_RESULT;
        }

        RefreshToken token = tokenOpt.get();
        Instant now = nowMillis();
        if (token.getExpiresAt() == null || !token.getExpiresAt().isAfter(now)) {
            return INVALID_RESULT;
        }

        // Validate user status and password version before honoring any ROTATED grace window.
        Optional<User> userOpt = userRepository.findById(token.getUserId());
        if (userOpt.isEmpty()) {
            refreshTokenRepository.revokeActiveByFamilyId(
                    token.getFamilyId(), now, RefreshTokenRevokeReason.USER_BLOCKED);
            return INVALID_RESULT;
        }

        User user = userOpt.get();
        if (user.getStatus() != UserStatus.ACTIVE || !user.isEnabled() || !user.isAccountNonLocked()) {
            refreshTokenRepository.revokeActiveByFamilyId(
                    token.getFamilyId(), now, RefreshTokenRevokeReason.USER_BLOCKED);
            return INVALID_RESULT;
        }

        if (user.getPasswordChangedAt() != null
                && (token.getCreatedAt() == null || token.getCreatedAt().isBefore(user.getPasswordChangedAt()))) {
            refreshTokenRepository.revokeActiveByFamilyId(
                    token.getFamilyId(), now, RefreshTokenRevokeReason.PASSWORD_CHANGE);
            return INVALID_RESULT;
        }

        if (token.getRevokedAt() != null) {
            if (token.getRevokedReason() == RefreshTokenRevokeReason.ROTATED) {
                boolean familyAlreadyRevoked = refreshTokenRepository
                        .existsByFamilyIdAndRevokedReasonIsNotNullAndRevokedReasonNot(
                                token.getFamilyId(), RefreshTokenRevokeReason.ROTATED);
                if (familyAlreadyRevoked) {
                    return INVALID_RESULT;
                }
                if (!now.isAfter(token.getRevokedAt().plusSeconds(graceSeconds))) {
                    String accessToken = jwtService.generateAccessToken(user);
                    return new RotationResult(RotationStatus.GRACE_HIT, accessToken, null, user);
                }
                refreshTokenRepository.revokeActiveByFamilyId(
                        token.getFamilyId(), now, RefreshTokenRevokeReason.REUSE_DETECTED);
                if (auditService != null) {
                    auditService.logEvent(
                            user.getId(),
                            user.getUsername(),
                            user.getRole() != null ? user.getRole().name() : null,
                            REUSE_AUDIT_ACTION,
                            "REFRESH_FAMILY:" + token.getFamilyId(),
                            null,
                            "Refresh token reuse detected after grace window; family revoked",
                            null
                    );
                }
                return INVALID_RESULT;
            }
            return INVALID_RESULT;
        }

        token.setRevokedAt(now);
        token.setRevokedReason(RefreshTokenRevokeReason.ROTATED);
        refreshTokenRepository.save(token);

        String newRawRefreshToken = generateRawToken();
        RefreshToken successor = RefreshToken.builder()
                .userId(token.getUserId())
                .familyId(token.getFamilyId())
                .tokenHash(hashToken(newRawRefreshToken))
                .createdAt(now)
                .expiresAt(now.plusMillis(refreshTokenTtlMillis))
                .build();
        refreshTokenRepository.save(successor);

        String accessToken = jwtService.generateAccessToken(user);
        return new RotationResult(RotationStatus.ROTATED, accessToken, newRawRefreshToken, user);
    }

    @Transactional
    public void revokeByRawToken(String rawRefreshToken, RefreshTokenRevokeReason reason) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        if (reason == null) {
            throw new IllegalArgumentException("Revoke reason must not be null");
        }
        String tokenHash = hashToken(rawRefreshToken);
        refreshTokenRepository.findByTokenHashForUpdate(tokenHash)
                .ifPresent(token -> refreshTokenRepository.revokeActiveByFamilyId(
                        token.getFamilyId(), nowMillis(), reason));
    }

    @Transactional
    public int revokeAllForUser(UUID userId, RefreshTokenRevokeReason reason) {
        if (userId == null) {
            return 0;
        }
        if (reason == null) {
            throw new IllegalArgumentException("Revoke reason must not be null");
        }
        return refreshTokenRepository.revokeActiveByUserId(userId, nowMillis(), reason);
    }

    public long getRefreshTokenTtlMillis() {
        return refreshTokenTtlMillis;
    }

    @Scheduled(fixedDelayString = "PT6H")
    @Transactional
    public int cleanupExpiredTokens() {
        Instant now = nowMillis();
        return refreshTokenRepository.deleteExpiredOrOldRevoked(
                now.minus(1, ChronoUnit.DAYS),
                now.minus(7, ChronoUnit.DAYS)
        );
    }

    public static String hashToken(String rawToken) {
        if (rawToken == null) {
            throw new IllegalArgumentException("Token must not be null");
        }
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm is unavailable", ex);
        }
    }

    private static String generateRawToken() {
        byte[] bytes = new byte[TOKEN_BYTE_LENGTH];
        SECURE_RANDOM.nextBytes(bytes);
        return BASE64_URL_ENCODER.encodeToString(bytes);
    }

    private Instant nowMillis() {
        return Instant.now(clock).truncatedTo(ChronoUnit.MILLIS);
    }
}
