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

@MappedSuperclass
@Getter
@Setter
public abstract class ScoreRound implements DistributableRound {
    @Id @GeneratedValue private UUID id;
    @Version private int version;
    private UUID studentId;
    private UUID competitionId;
    @Enumerated(EnumType.STRING)
    private LotteryStakeSource stakeSource;
    private Integer stakeSlot;
    private BigDecimal stake;
    private Instant createdAt;
    private Instant deadline;
    private Instant finishedAt;
    private BigDecimal delta;
    private BigDecimal remaining = BigDecimal.ZERO;
    @JdbcTypeCode(SqlTypes.JSON)
    private List<LotteryAllocation> transfers = List.of();
}
