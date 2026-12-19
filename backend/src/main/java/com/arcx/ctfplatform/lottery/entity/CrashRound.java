package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;

@Entity
@Table(name = "crash_rounds")
@Getter @Setter
public class CrashRound extends ScoreRound {
    @JdbcTypeCode(SqlTypes.JSON)
    private CrashConfig.Rules rules;
    private BigDecimal crashAt;
    private BigDecimal autoAt;
    private BigDecimal multiplier;
    private BigDecimal ctfCarry = BigDecimal.ZERO;
    @Enumerated(EnumType.STRING)
    private Outcome outcome;

    public enum Outcome { MANUAL, AUTO, CAP, CRASH }
}
