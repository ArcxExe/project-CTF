package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "lottery_spins")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class LotterySpin {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "stake_source", nullable = false, length = 20)
    private LotteryStakeSource stakeSource;

    @Column(name = "stake_slot")
    private Integer stakeSlot;

    @Column(name = "stake_amount", nullable = false, precision = 8, scale = 2)
    private BigDecimal stakeAmount;

    @Column(name = "stake_multiplier", nullable = false, precision = 10, scale = 2)
    @Builder.Default
    private BigDecimal stakeMultiplier = BigDecimal.ONE;

    @Column(name = "reward_id")
    private UUID rewardId;

    @Column(name = "reward_label", nullable = false, length = 120)
    private String rewardLabel;

    @Enumerated(EnumType.STRING)
    @Column(name = "reward_type", nullable = false, length = 30)
    private LotteryRewardType rewardType;

    @Column(name = "reward_value", nullable = false, precision = 8, scale = 2)
    private BigDecimal rewardValue;

    @Column(name = "reward_color", nullable = false, length = 20)
    @Builder.Default
    private String rewardColor = "#3b82f6";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private LotterySpinStatus status;

    @Column(name = "target_slot")
    private Integer targetSlot;

    @Column(name = "applied_delta", precision = 8, scale = 2)
    private BigDecimal appliedDelta;

    @Column(name = "previous_value", precision = 8, scale = 2)
    private BigDecimal previousValue;

    @Column(name = "new_value", precision = 8, scale = 2)
    private BigDecimal newValue;

    @Column(name = "remaining_value", nullable = false, precision = 8, scale = 2)
    @Builder.Default
    private BigDecimal remainingValue = BigDecimal.ZERO;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "allocations", columnDefinition = "jsonb", nullable = false)
    @Builder.Default
    private List<LotteryAllocation> allocations = new ArrayList<>();

    @Column(name = "target_deadline_at")
    private Instant targetDeadlineAt;

    @Column(name = "auto_applied", nullable = false)
    @Builder.Default
    private boolean autoApplied = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "applied_at")
    private Instant appliedAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }
}
