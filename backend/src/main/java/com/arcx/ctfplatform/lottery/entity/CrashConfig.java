package com.arcx.ctfplatform.lottery.entity;

import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.util.Map;

@Entity
@Table(name = "crash_config")
@Getter @Setter
public class CrashConfig {
    @Id private short id;
    @Version private int version;
    @JdbcTypeCode(SqlTypes.JSON)
    private Rules rules;

    public record Rules(@NotNull Boolean enabled, @Min(0) @Max(100) int launchRisk,
                        @Min(1) @Max(100) int survival, @Min(2) @Max(15) int seconds,
                        @NotNull @DecimalMin("1.01") @Max(1000) @Digits(integer=4, fraction=2) BigDecimal cap,
                        @NotNull Map<LotteryStakeSource, Limit> limits,
                        @NotNull @DecimalMin("1.01") @Max(1000) @Digits(integer=4, fraction=2) BigDecimal minCashout,
                        @NotNull @Min(0) @Max(1000) Integer dailyLimit) {}
}
