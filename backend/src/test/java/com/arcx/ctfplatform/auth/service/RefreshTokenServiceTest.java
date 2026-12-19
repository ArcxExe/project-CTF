package com.arcx.ctfplatform.auth.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.auth.entity.RefreshToken;
import com.arcx.ctfplatform.auth.entity.RefreshTokenRevokeReason;
import com.arcx.ctfplatform.auth.repository.RefreshTokenRepository;
import com.arcx.ctfplatform.auth.service.RefreshTokenService.RotationResult;
import com.arcx.ctfplatform.auth.service.RefreshTokenService.RotationStatus;
import com.arcx.ctfplatform.common.security.JwtService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RefreshTokenServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-19T06:00:00.123Z");
    private static final long REFRESH_TTL_MILLIS = 2_592_000_000L; // 30 days
    private static final long GRACE_SECONDS = 30L;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private JwtService jwtService;

    @Mock
    private AuditService auditService;

    private RefreshTokenService refreshTokenService;

    @BeforeEach
    void setUp() {
        Clock fixedClock = Clock.fixed(NOW, ZoneOffset.UTC);
        refreshTokenService = new RefreshTokenService(
                refreshTokenRepository,
                userRepository,
                jwtService,
                auditService,
                REFRESH_TTL_MILLIS,
                GRACE_SECONDS,
                fixedClock
        );
    }

    @Test
    void issueRefreshToken_storesOnlySha256HashAndReturnsOpaqueToken() {
        User user = activeUser(NOW.minus(1, ChronoUnit.HOURS));
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        String rawToken = refreshTokenService.issueRefreshToken(user);

        assertThat(rawToken).isNotBlank().doesNotContain("=");
        assertThat(Base64.getUrlDecoder().decode(rawToken)).hasSize(32);

        ArgumentCaptor<RefreshToken> captor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(captor.capture());
        RefreshToken saved = captor.getValue();

        String expectedHash = sha256Hex(rawToken);
        assertThat(saved.getUserId()).isEqualTo(user.getId());
        assertThat(saved.getFamilyId()).isNotNull();
        assertThat(saved.getTokenHash()).isEqualTo(expectedHash).hasSize(64).isNotEqualTo(rawToken);
        assertThat(saved.getCreatedAt()).isEqualTo(NOW);
        assertThat(saved.getExpiresAt()).isEqualTo(NOW.plusMillis(REFRESH_TTL_MILLIS));
        assertThat(saved.getRevokedAt()).isNull();
        assertThat(saved.getRevokedReason()).isNull();
        assertThat(refreshTokenService.getRefreshTokenTtlMillis()).isEqualTo(REFRESH_TTL_MILLIS);
    }

    @Test
    void issueRefreshToken_clampsCreatedAtWhenPasswordChangedAtIsAheadOfNow() {
        Instant passwordChangedAt = NOW.plusMillis(5);
        Instant expectedCreatedAt = passwordChangedAt.truncatedTo(ChronoUnit.MILLIS);
        User user = activeUser(passwordChangedAt);
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        String rawToken = refreshTokenService.issueRefreshToken(user);

        ArgumentCaptor<RefreshToken> captor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository).save(captor.capture());
        RefreshToken issued = captor.getValue();
        assertThat(issued.getCreatedAt()).isEqualTo(expectedCreatedAt);
        assertThat(issued.getExpiresAt()).isEqualTo(expectedCreatedAt.plusMillis(REFRESH_TTL_MILLIS));

        when(refreshTokenRepository.findByTokenHashForUpdate(issued.getTokenHash()))
                .thenReturn(Optional.of(issued));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(jwtService.generateAccessToken(user)).thenReturn("clamped-access-jwt");

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.ROTATED);
        assertThat(result.accessToken()).isEqualTo("clamped-access-jwt");
        assertThat(result.refreshToken()).isNotBlank().isNotEqualTo(rawToken);
        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
    }

    @Test
    void rotate_activeTokenMarksRotatedAndCreatesSuccessorInSameFamilyWithRollingExpiry() {
        String rawToken = "active-raw-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        User user = activeUser(NOW.minus(2, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.DAYS))
                .expiresAt(NOW.plus(10, ChronoUnit.DAYS))
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));
        when(jwtService.generateAccessToken(user)).thenReturn("new-access-jwt");

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.ROTATED);
        assertThat(result.accessToken()).isEqualTo("new-access-jwt");
        assertThat(result.refreshToken()).isNotBlank().isNotEqualTo(rawToken).doesNotContain("=");
        assertThat(Base64.getUrlDecoder().decode(result.refreshToken())).hasSize(32);
        assertThat(result.user()).isSameAs(user);

        ArgumentCaptor<RefreshToken> captor = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokenRepository, times(2)).save(captor.capture());
        List<RefreshToken> savedTokens = captor.getAllValues();

        RefreshToken oldToken = savedTokens.get(0);
        assertThat(oldToken.getId()).isEqualTo(existing.getId());
        assertThat(oldToken.getRevokedAt()).isEqualTo(NOW);
        assertThat(oldToken.getRevokedReason()).isEqualTo(RefreshTokenRevokeReason.ROTATED);

        RefreshToken successor = savedTokens.get(1);
        assertThat(successor.getUserId()).isEqualTo(user.getId());
        assertThat(successor.getFamilyId()).isEqualTo(familyId);
        assertThat(successor.getTokenHash()).isEqualTo(sha256Hex(result.refreshToken()));
        assertThat(successor.getCreatedAt()).isEqualTo(NOW);
        assertThat(successor.getExpiresAt()).isEqualTo(NOW.plusMillis(REFRESH_TTL_MILLIS));
        assertThat(successor.getRevokedAt()).isNull();
        assertThat(successor.getRevokedReason()).isNull();

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
    }

    @Test
    void rotate_withinGraceWindowReturnsGraceHitWithoutRevokingFamilyOrMintingRefresh() {
        String rawToken = "recently-rotated-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(10))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(jwtService.generateAccessToken(user)).thenReturn("grace-access-jwt");

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.GRACE_HIT);
        assertThat(result.accessToken()).isEqualTo("grace-access-jwt");
        assertThat(result.refreshToken()).isNull();
        assertThat(result.user()).isSameAs(user);

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
        verify(refreshTokenRepository, never()).save(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void rotate_afterGraceWindowRevokesFamilyAndLogsAudit() {
        String rawToken = "reused-after-grace-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(31))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(refreshTokenRepository.existsByFamilyIdAndRevokedReasonIsNotNullAndRevokedReasonNot(
                familyId, RefreshTokenRevokeReason.ROTATED)).thenReturn(false);

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(result.accessToken()).isNull();
        assertThat(result.refreshToken()).isNull();
        assertThat(result.user()).isNull();

        verify(refreshTokenRepository).revokeActiveByFamilyId(familyId, NOW, RefreshTokenRevokeReason.REUSE_DETECTED);
        verify(refreshTokenRepository, never()).save(any());
        verifyNoInteractions(jwtService);

        ArgumentCaptor<String> actionCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> targetCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> oldValueCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> newValueCaptor = ArgumentCaptor.forClass(String.class);
        verify(auditService).logEvent(
                any(UUID.class),
                anyString(),
                anyString(),
                actionCaptor.capture(),
                targetCaptor.capture(),
                oldValueCaptor.capture(),
                newValueCaptor.capture(),
                any()
        );
        assertThat(actionCaptor.getValue()).isEqualTo("REFRESH_TOKEN_REUSE_DETECTED");
        assertThat(targetCaptor.getValue()).doesNotContain(rawToken).doesNotContain(tokenHash);
        assertThat(oldValueCaptor.getValue()).isNull();
        assertThat(newValueCaptor.getValue()).doesNotContain(rawToken).doesNotContain(tokenHash);
    }

    @Test
    void rotate_withinGraceWindowAfterFamilyRevokedReturnsInvalid() {
        String rawToken = "rotated-before-logout-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(10))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(refreshTokenRepository.existsByFamilyIdAndRevokedReasonIsNotNullAndRevokedReasonNot(
                familyId, RefreshTokenRevokeReason.ROTATED)).thenReturn(true);

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(result.accessToken()).isNull();
        assertThat(result.refreshToken()).isNull();
        assertThat(result.user()).isNull();

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
        verify(refreshTokenRepository, never()).save(any());
        verifyNoInteractions(jwtService, auditService);
    }

    @Test
    void rotate_afterGraceWindowWhenFamilyAlreadyRevokedSkipsRedundantAuditAndReturnsInvalid() {
        String rawToken = "reused-after-family-revoked-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(31))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(refreshTokenRepository.existsByFamilyIdAndRevokedReasonIsNotNullAndRevokedReasonNot(
                familyId, RefreshTokenRevokeReason.ROTATED)).thenReturn(true);

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(result.accessToken()).isNull();
        assertThat(result.refreshToken()).isNull();
        assertThat(result.user()).isNull();

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
        verify(refreshTokenRepository, never()).save(any());
        verifyNoInteractions(jwtService, auditService);
    }

    @Test
    void rotate_blockedOrPasswordChangedUserEvenWithinGraceWindowRevokesFamilyAndReturnsInvalid() {
        // Case 1: Blocked user within grace window
        String blockedRaw = "blocked-user-grace-token";
        String blockedHash = RefreshTokenService.hashToken(blockedRaw);
        UUID blockedFamilyId = UUID.randomUUID();
        User blockedUser = User.builder()
                .id(UUID.randomUUID())
                .email("blocked@test.local")
                .username("blocked")
                .passwordHash("hash")
                .role(Role.STUDENT)
                .status(UserStatus.BLOCKED)
                .passwordChangedAt(NOW.minus(1, ChronoUnit.DAYS))
                .build();
        RefreshToken blockedToken = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(blockedUser.getId())
                .familyId(blockedFamilyId)
                .tokenHash(blockedHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(5))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(blockedHash)).thenReturn(Optional.of(blockedToken));
        when(userRepository.findById(blockedUser.getId())).thenReturn(Optional.of(blockedUser));

        RotationResult blockedResult = refreshTokenService.rotate(blockedRaw);

        assertThat(blockedResult.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(blockedResult.accessToken()).isNull();
        assertThat(blockedResult.refreshToken()).isNull();
        assertThat(blockedResult.user()).isNull();
        verify(refreshTokenRepository).revokeActiveByFamilyId(blockedFamilyId, NOW, RefreshTokenRevokeReason.USER_BLOCKED);

        // Case 2: Password changed after token creation, still within grace window
        String pwdRaw = "pwd-changed-grace-token";
        String pwdHash = RefreshTokenService.hashToken(pwdRaw);
        UUID pwdFamilyId = UUID.randomUUID();
        Instant tokenCreatedAt = NOW.minus(10, ChronoUnit.MINUTES);
        User pwdChangedUser = activeUser(tokenCreatedAt.plusMillis(1));
        RefreshToken pwdToken = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(pwdChangedUser.getId())
                .familyId(pwdFamilyId)
                .tokenHash(pwdHash)
                .createdAt(tokenCreatedAt)
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(5))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(pwdHash)).thenReturn(Optional.of(pwdToken));
        when(userRepository.findById(pwdChangedUser.getId())).thenReturn(Optional.of(pwdChangedUser));

        RotationResult pwdResult = refreshTokenService.rotate(pwdRaw);

        assertThat(pwdResult.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(pwdResult.accessToken()).isNull();
        assertThat(pwdResult.refreshToken()).isNull();
        assertThat(pwdResult.user()).isNull();
        verify(refreshTokenRepository).revokeActiveByFamilyId(pwdFamilyId, NOW, RefreshTokenRevokeReason.PASSWORD_CHANGE);
        verifyNoInteractions(jwtService);
        verifyNoInteractions(auditService);
    }

    @Test
    void rotate_revokedByLogoutOrExpiredReturnsInvalidWithoutGraceWindow() {
        // Case 1: LOGOUT 1s ago
        String logoutRaw = "logout-token";
        String logoutHash = RefreshTokenService.hashToken(logoutRaw);
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken logoutToken = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(UUID.randomUUID())
                .tokenHash(logoutHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(1))
                .revokedReason(RefreshTokenRevokeReason.LOGOUT)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(logoutHash)).thenReturn(Optional.of(logoutToken));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));

        RotationResult logoutResult = refreshTokenService.rotate(logoutRaw);
        assertThat(logoutResult.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(logoutResult.accessToken()).isNull();
        assertThat(logoutResult.refreshToken()).isNull();

        // Case 2: Expired 1s ago
        String expiredRaw = "expired-token";
        String expiredHash = RefreshTokenService.hashToken(expiredRaw);
        RefreshToken expiredToken = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(UUID.randomUUID())
                .tokenHash(expiredHash)
                .createdAt(NOW.minus(31, ChronoUnit.DAYS))
                .expiresAt(NOW.minusSeconds(1))
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(expiredHash)).thenReturn(Optional.of(expiredToken));

        RotationResult expiredResult = refreshTokenService.rotate(expiredRaw);
        assertThat(expiredResult.status()).isEqualTo(RotationStatus.INVALID);
        assertThat(expiredResult.accessToken()).isNull();
        assertThat(expiredResult.refreshToken()).isNull();

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
        verifyNoInteractions(jwtService);
        verifyNoInteractions(auditService);
    }

    @Test
    void rotate_missingBlankOrUnknownTokenReturnsInvalidWithoutRevoking() {
        when(refreshTokenRepository.findByTokenHashForUpdate(RefreshTokenService.hashToken("unknown")))
                .thenReturn(Optional.empty());

        assertThat(refreshTokenService.rotate(null).status()).isEqualTo(RotationStatus.INVALID);
        assertThat(refreshTokenService.rotate("   ").status()).isEqualTo(RotationStatus.INVALID);
        assertThat(refreshTokenService.rotate("unknown").status()).isEqualTo(RotationStatus.INVALID);

        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
        verifyNoInteractions(userRepository, jwtService, auditService);
    }

    @Test
    void rotate_atExactGraceWindowBoundaryReturnsGraceHit() {
        String rawToken = "boundary-grace-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        User user = activeUser(NOW.minus(1, ChronoUnit.DAYS));
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .familyId(UUID.randomUUID())
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .revokedAt(NOW.minusSeconds(GRACE_SECONDS))
                .revokedReason(RefreshTokenRevokeReason.ROTATED)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(jwtService.generateAccessToken(user)).thenReturn("boundary-access-jwt");

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.GRACE_HIT);
        assertThat(result.accessToken()).isEqualTo("boundary-access-jwt");
        assertThat(result.refreshToken()).isNull();
        verify(refreshTokenRepository, never()).revokeActiveByFamilyId(any(), any(), any());
    }

    @Test
    void rotate_missingUserRevokesFamilyWithUserBlocked() {
        String rawToken = "orphan-token";
        String tokenHash = RefreshTokenService.hashToken(rawToken);
        UUID familyId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        RefreshToken existing = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .familyId(familyId)
                .tokenHash(tokenHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(20, ChronoUnit.DAYS))
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(existing));
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        RotationResult result = refreshTokenService.rotate(rawToken);

        assertThat(result.status()).isEqualTo(RotationStatus.INVALID);
        verify(refreshTokenRepository).revokeActiveByFamilyId(familyId, NOW, RefreshTokenRevokeReason.USER_BLOCKED);
        verifyNoInteractions(jwtService, auditService);
    }

    @Test
    void revokeByRawToken_revokesEntireFamilyIdempotently() {
        String knownRaw = "known-token";
        String knownHash = RefreshTokenService.hashToken(knownRaw);
        UUID familyId = UUID.randomUUID();
        RefreshToken token = RefreshToken.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .familyId(familyId)
                .tokenHash(knownHash)
                .createdAt(NOW.minus(1, ChronoUnit.HOURS))
                .expiresAt(NOW.plus(10, ChronoUnit.DAYS))
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(knownHash)).thenReturn(Optional.of(token));
        when(refreshTokenRepository.findByTokenHashForUpdate(RefreshTokenService.hashToken("unknown")))
                .thenReturn(Optional.empty());

        refreshTokenService.revokeByRawToken(knownRaw, RefreshTokenRevokeReason.LOGOUT);
        refreshTokenService.revokeByRawToken(knownRaw, RefreshTokenRevokeReason.LOGOUT);
        refreshTokenService.revokeByRawToken("unknown", RefreshTokenRevokeReason.LOGOUT);
        refreshTokenService.revokeByRawToken("  ", RefreshTokenRevokeReason.LOGOUT);
        refreshTokenService.revokeByRawToken(null, RefreshTokenRevokeReason.LOGOUT);

        verify(refreshTokenRepository, times(2))
                .revokeActiveByFamilyId(familyId, NOW, RefreshTokenRevokeReason.LOGOUT);
    }

    @Test
    void revokeAllForUser_delegatesToRepository() {
        UUID userId = UUID.randomUUID();
        when(refreshTokenRepository.revokeActiveByUserId(userId, NOW, RefreshTokenRevokeReason.PASSWORD_CHANGE))
                .thenReturn(3);

        int revoked = refreshTokenService.revokeAllForUser(userId, RefreshTokenRevokeReason.PASSWORD_CHANGE);

        assertThat(revoked).isEqualTo(3);
        verify(refreshTokenRepository).revokeActiveByUserId(userId, NOW, RefreshTokenRevokeReason.PASSWORD_CHANGE);
    }

    @Test
    void cleanupExpiredTokens_deletesExpired1DayAndRevoked7Days() {
        Instant expectedExpiredBefore = NOW.minus(1, ChronoUnit.DAYS);
        Instant expectedRevokedBefore = NOW.minus(7, ChronoUnit.DAYS);
        when(refreshTokenRepository.deleteExpiredOrOldRevoked(expectedExpiredBefore, expectedRevokedBefore))
                .thenReturn(5);

        int deleted = refreshTokenService.cleanupExpiredTokens();

        assertThat(deleted).isEqualTo(5);
        verify(refreshTokenRepository).deleteExpiredOrOldRevoked(expectedExpiredBefore, expectedRevokedBefore);
    }

    private static User activeUser(Instant passwordChangedAt) {
        return User.builder()
                .id(UUID.randomUUID())
                .email("student@test.local")
                .username("student")
                .passwordHash("encoded")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .passwordChangedAt(passwordChangedAt)
                .build();
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new AssertionError(ex);
        }
    }
}
