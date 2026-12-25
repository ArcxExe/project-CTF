package com.arcx.ctfplatform.modifiers.entity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "promo_codes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class PromoCode {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(nullable = false, unique = true, length = 50)
    private String code;

    @Enumerated(EnumType.STRING)
    @Column(name = "modifier_type", nullable = false, length = 50)
    private PromoModifierType modifierType;

    @Column(nullable = false, precision = 8, scale = 2)
    private BigDecimal value;

    @Column(name = "max_uses", nullable = false)
    @Builder.Default
    private int maxUses = 1;

    @Column(name = "used_count", nullable = false)
    @Builder.Default
    private int usedCount = 0;

    @Column(name = "expires_at")
    private Instant expiresAt;

    public PromoCodeStatus resolveStatus(Instant now) {
        if (usedCount >= maxUses) {
            return PromoCodeStatus.EXHAUSTED;
        }
        if (expiresAt != null && !expiresAt.isAfter(now)) {
            return PromoCodeStatus.EXPIRED;
        }
        return PromoCodeStatus.ACTIVE;
    }
}

