package com.arcx.ctfplatform.modifiers.repository;

import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PromoCodeClaimRepository extends JpaRepository<PromoCodeClaim, UUID> {
    List<PromoCodeClaim> findAllByStudentId(UUID studentId);
    boolean existsByPromoCodeIdAndStudentId(UUID promoCodeId, UUID studentId);
    List<PromoCodeClaim> findAllByPromoCodeId(UUID promoCodeId);
    List<PromoCodeClaim> findAllByPromoCodeIdOrderByClaimedAtDesc(UUID promoCodeId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM PromoCodeClaim c JOIN FETCH c.promoCode WHERE c.id = :id")
    Optional<PromoCodeClaim> findByIdForUpdate(@Param("id") UUID id);

    @Query("SELECT c FROM PromoCodeClaim c JOIN FETCH c.promoCode")
    List<PromoCodeClaim> findAllWithPromoCode();

    @Query("SELECT c FROM PromoCodeClaim c JOIN FETCH c.promoCode ORDER BY c.claimedAt DESC")
    List<PromoCodeClaim> findAllWithPromoCodeOrderByClaimedAtDesc();

    @Query("SELECT c FROM PromoCodeClaim c JOIN FETCH c.promoCode WHERE c.studentId = :studentId")
    List<PromoCodeClaim> findAllByStudentIdWithPromoCode(@Param("studentId") UUID studentId);

    @Query("SELECT c FROM PromoCodeClaim c JOIN FETCH c.promoCode WHERE c.studentId = :studentId ORDER BY c.claimedAt DESC")
    List<PromoCodeClaim> findAllByStudentIdWithPromoCodeOrderByClaimedAtDesc(@Param("studentId") UUID studentId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM PromoCodeClaim c")
    int deleteAllClaims();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM PromoCodeClaim c WHERE c.studentId IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);
}
