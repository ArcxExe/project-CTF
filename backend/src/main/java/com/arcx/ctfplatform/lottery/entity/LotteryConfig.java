package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "lottery_config")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class LotteryConfig {

    @Id
    private Short id;

    @Column(nullable = false)
    @Builder.Default
    private boolean enabled = false;

    @Column(nullable = false, length = 200)
    @Builder.Default
    private String title = "Додеп";

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "accept_ctf", nullable = false)
    @Builder.Default
    private boolean acceptCtf = true;

    @Column(name = "min_bet_ctf", nullable = false)
    @Builder.Default
    private Integer minBetCtf = 10;

    @Column(name = "accept_lab", nullable = false)
    @Builder.Default
    private boolean acceptLab = true;

    @Column(name = "min_bet_lab", nullable = false, precision = 6, scale = 2)
    @Builder.Default
    private BigDecimal minBetLab = BigDecimal.valueOf(2.00);

    @Column(name = "accept_kt", nullable = false)
    @Builder.Default
    private boolean acceptKt = true;

    @Column(name = "min_bet_kt", nullable = false, precision = 6, scale = 2)
    @Builder.Default
    private BigDecimal minBetKt = BigDecimal.valueOf(2.00);

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        if (this.id == null) {
            this.id = 1;
        }
        if (this.updatedAt == null) {
            this.updatedAt = Instant.now();
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
