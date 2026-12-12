package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.entity.LotteryConfig;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LotteryConfigRepository extends JpaRepository<LotteryConfig, Short> {
}
