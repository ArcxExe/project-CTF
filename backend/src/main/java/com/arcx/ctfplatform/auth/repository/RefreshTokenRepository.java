package com.arcx.ctfplatform.auth.repository;

import com.arcx.ctfplatform.auth.entity.RefreshToken;
import com.arcx.ctfplatform.auth.entity.RefreshTokenRevokeReason;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM RefreshToken r WHERE r.tokenHash = :tokenHash")
    Optional<RefreshToken> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    boolean existsByFamilyIdAndRevokedReasonIsNotNullAndRevokedReasonNot(
            UUID familyId,
            RefreshTokenRevokeReason reason);

    @Modifying
    @Query("UPDATE RefreshToken r SET r.revokedAt = :now, r.revokedReason = :reason " +
           "WHERE r.familyId = :familyId AND r.revokedAt IS NULL")
    int revokeActiveByFamilyId(
            @Param("familyId") UUID familyId,
            @Param("now") Instant now,
            @Param("reason") RefreshTokenRevokeReason reason);

    @Modifying
    @Query("UPDATE RefreshToken r SET r.revokedAt = :now, r.revokedReason = :reason " +
           "WHERE r.userId = :userId AND r.revokedAt IS NULL")
    int revokeActiveByUserId(
            @Param("userId") UUID userId,
            @Param("now") Instant now,
            @Param("reason") RefreshTokenRevokeReason reason);

    @Modifying
    @Query("DELETE FROM RefreshToken r " +
           "WHERE r.expiresAt < :expiredBefore OR (r.revokedAt IS NOT NULL AND r.revokedAt < :revokedBefore)")
    int deleteExpiredOrOldRevoked(
            @Param("expiredBefore") Instant expiredBefore,
            @Param("revokedBefore") Instant revokedBefore);
}
