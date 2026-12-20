package com.arcx.ctfplatform.lottery.entity;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public interface DistributableRound {
    UUID getId();
    int getVersion();
    UUID getCompetitionId();
    LotteryStakeSource getStakeSource();
    Integer getStakeSlot();
    BigDecimal getDelta();
    void setDelta(BigDecimal delta);
    BigDecimal getRemaining();
    void setRemaining(BigDecimal remaining);
    List<LotteryAllocation> getTransfers();
    void setTransfers(List<LotteryAllocation> transfers);
}
