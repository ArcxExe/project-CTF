package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.*;
import com.arcx.ctfplatform.lottery.service.BlackjackService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class BlackjackController {
    private final BlackjackService blackjack;

    @GetMapping("/api/lottery/blackjack")
    public State state(Authentication auth) {
        return blackjack.state(auth);
    }

    @DeleteMapping("/api/lottery/blackjack/history")
    public State clearHistory(Authentication auth) {
        return blackjack.clearHistory(auth);
    }

    @PostMapping("/api/lottery/blackjack/deal")
    public State deal(Authentication auth, @Valid @RequestBody Deal request) {
        return blackjack.deal(auth, request);
    }

    @PostMapping("/api/lottery/blackjack/transfer")
    public State transfer(Authentication auth, @Valid @RequestBody Transfer request) {
        return blackjack.transfer(auth, request);
    }

    @PostMapping("/api/lottery/blackjack/move")
    public State move(Authentication auth, @Valid @RequestBody Move request) {
        return blackjack.move(auth, request);
    }

    @GetMapping("/api/admin/lottery/blackjack")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState admin(@AuthenticationPrincipal User actor, @ModelAttribute AdminHistory.Filter filter) {
        return blackjack.admin(actor, filter);
    }

    @DeleteMapping("/api/admin/lottery/blackjack/history")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState clearAdminHistory(@AuthenticationPrincipal User actor) {
        return blackjack.clearAdminHistory(actor);
    }

    @PutMapping("/api/admin/lottery/blackjack")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState configure(@AuthenticationPrincipal User actor, @Valid @RequestBody Settings settings) {
        return blackjack.configure(actor, settings);
    }
}
