package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.Map;

@Entity
@Table(name = "roulette_config")
@Getter
@Setter
public class RouletteConfig {
    @Id private short id;
    private boolean enabled;
    private int houseEdge;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<LotteryStakeSource, BlackjackConfig.Limit> limits;
}