package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "roulette_spins")
@Getter
@Setter
public class RouletteSpin implements DistributableRound {
    @Id @GeneratedValue private UUID id;
    @Version private int version;
    private UUID studentId;
    private UUID competitionId;
    @Enumerated(EnumType.STRING)
    private LotteryStakeSource stakeSource;
    private Integer stakeSlot;
    private BigDecimal totalStake;
    private BigDecimal stakeLimit;
    private int houseEdge;
    private String pocket;
    private boolean rigged;
    private BigDecimal totalDelta;
    private BigDecimal remaining = BigDecimal.ZERO;
    @JdbcTypeCode(SqlTypes.JSON)
    private List<LotteryAllocation> transfers = List.of();
    private Instant createdAt;

    @JdbcTypeCode(SqlTypes.JSON)
    private List<BetSnapshot> bets;

    @Override
    public BigDecimal getDelta() {
        return totalDelta;
    }

    @Override
    public void setDelta(BigDecimal delta) {
        this.totalDelta = delta;
    }

    public record BetSnapshot(
            String type,
            String pocket,
            BigDecimal stake,
            boolean won,
            BigDecimal delta
    ) {}
}