package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.entity.LotteryReward;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface LotteryRewardRepository extends JpaRepository<LotteryReward, UUID> {
    List<LotteryReward> findAllByActiveTrueOrderBySortOrderAscCreatedAtAsc();
    List<LotteryReward> findAllByOrderBySortOrderAscCreatedAtAsc();
}
