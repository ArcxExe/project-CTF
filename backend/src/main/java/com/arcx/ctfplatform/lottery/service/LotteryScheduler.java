package com.arcx.ctfplatform.lottery.service;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class LotteryScheduler {

    private final LotteryService lotteryService;

    @Scheduled(fixedRate = 60000)
    public void autoApplyExpiredPenalties() {
        lotteryService.autoApplyExpiredPenalties();
    }
}
