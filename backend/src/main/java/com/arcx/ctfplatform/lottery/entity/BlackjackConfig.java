package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.util.Map;

@Entity
@Table(name = "blackjack_config")
@Getter
@Setter
public class BlackjackConfig {
    @Id private short id;
    private boolean enabled;
    private int dealerEdge;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<LotteryStakeSource, Limit> limits;

    public record Limit(boolean enabled, BigDecimal min, BigDecimal max) {}
}
