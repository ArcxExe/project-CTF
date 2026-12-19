package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class CrashScheduler {
    private final CrashRoundRepository rounds;
    private final CrashService game;
    private final TimeProvider clock;

    @Scheduled(fixedDelay = 1000)
    public void settleFlights() {
        for (var id : rounds.due(clock.now())) {
            try {
                game.expire(id);
            } catch (RuntimeException e) {
                log.error("Cannot settle flight for student {}", id, e);
            }
        }
    }
}
