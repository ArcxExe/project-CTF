package com.arcx.ctfplatform.modifiers.entity;

import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "promo_code_claims")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class PromoCodeClaim {

    @Id
    @GeneratedValue
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "promo_code_id", nullable = false)
    private PromoCode promoCode;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "claimed_at", nullable = false)
    private Instant claimedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private PromoCodeClaimStatus status = PromoCodeClaimStatus.APPLIED;

    @Column(name = "remaining_value", nullable = false, precision = 8, scale = 2)
    @Builder.Default
    private BigDecimal remainingValue = BigDecimal.ZERO;

    @Column(name = "applied_delta", precision = 8, scale = 2)
    private BigDecimal appliedDelta;

    @Column(name = "previous_value", precision = 8, scale = 2)
    private BigDecimal previousValue;

    @Column(name = "new_value", precision = 8, scale = 2)
    private BigDecimal newValue;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "allocations", columnDefinition = "jsonb", nullable = false)
    @Builder.Default
    private List<LotteryAllocation> allocations = new ArrayList<>();

    @Column(name = "applied_at")
    private Instant appliedAt;
}
