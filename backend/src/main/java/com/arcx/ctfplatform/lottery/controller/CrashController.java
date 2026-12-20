package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.CrashDto.*;
import com.arcx.ctfplatform.lottery.entity.CrashRound.Outcome;
import com.arcx.ctfplatform.lottery.service.CrashCashoutRequests;
import com.arcx.ctfplatform.lottery.service.CrashService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/lottery/crash")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class CrashController {
    private final CrashService game;
    private final CrashCashoutRequests cashouts;

    @GetMapping
    public State state(Authentication auth) { return game.state(auth); }

    @GetMapping("/pulse/{id}")
    public Pulse pulse(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        return game.pulse(user, id);
    }

    @PostMapping("/launch")
    public State launch(Authentication auth, @Valid @RequestBody Launch request) { return game.launch(auth, request); }

    @PostMapping("/cashout")
    public State cashout(Authentication auth, @AuthenticationPrincipal User user, @Valid @RequestBody Cashout request) {
        return cashouts.submit(user.getId(), request.id(), () -> game.cashout(auth, request));
    }

    @PostMapping("/transfer")
    public State transfer(Authentication auth, @Valid @RequestBody Transfer request) { return game.transfer(auth, request); }
}

@RestController
@RequestMapping("/api/admin/lottery/crash")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
class CrashAdminController {
    private final CrashService game;

    @GetMapping
    public AdminState admin(@ModelAttribute AdminHistory.Filter filter, @RequestParam(required=false) Outcome outcome,
                            @RequestParam(required=false) Order order) {
        return game.admin(filter, outcome, order);
    }

    @PutMapping
    public Settings configure(@AuthenticationPrincipal User actor, @Valid @RequestBody Settings request) {
        return game.configure(actor, request);
    }
}
