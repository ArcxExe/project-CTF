package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.MappedSuperclass;
import lombok.Getter;
import lombok.Setter;
import java.math.BigDecimal;

/** CTF accepts whole points only. Keep the unused fraction for the next transfer. */
@MappedSuperclass
@Getter @Setter
public abstract class CarryRound extends ScoreRound {
    private BigDecimal ctfCarry = BigDecimal.ZERO;
}
