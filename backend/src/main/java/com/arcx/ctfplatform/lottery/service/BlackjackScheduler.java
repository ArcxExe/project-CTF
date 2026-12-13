package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class BlackjackScheduler {
    private final BlackjackRoundRepository rounds;
    private final BlackjackService service;
    private final TimeProvider clock;

    @Scheduled(fixedDelay = 30000)
    public void finishExpired() {
        for (java.util.UUID id : rounds.expiredStudents(clock.now())) {
            try {
                service.expire(id);
            } catch (RuntimeException e) {
                log.error("Could not settle blackjack for student {}", id, e);
            }
        }
    }
}
