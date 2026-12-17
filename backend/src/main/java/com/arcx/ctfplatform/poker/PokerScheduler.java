package com.arcx.ctfplatform.poker;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
class PokerScheduler {
    private final PokerStore store;
    private final PokerService game;

    @Scheduled(fixedDelay = 1000)
    public void tick() {
        for (var id : store.expired(game.now())) {
            try { game.expire(id); }
            catch (RuntimeException e) { log.error("Poker table {} timeout failed", id, e); }
        }
    }
}
