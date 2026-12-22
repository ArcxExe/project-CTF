package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.SlotDto.*;
import com.arcx.ctfplatform.lottery.service.SlotService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/lottery/slots")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class SlotController {
    private final SlotService game;

    @GetMapping
    public State state(Authentication auth) { return game.state(auth); }

    @DeleteMapping("/history")
    public State clearHistory(Authentication auth) { return game.clearHistory(auth); }

    @PostMapping("/spin")
    public State spin(Authentication auth, @Valid @RequestBody Spin request) { return game.spin(auth, request); }

    @PostMapping("/transfer")
    public State transfer(Authentication auth, @Valid @RequestBody Transfer request) { return game.transfer(auth, request); }
}

@RestController
@RequestMapping("/api/admin/lottery/slots")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
class SlotAdminController {
    private final SlotService game;

    @GetMapping
    public AdminState admin(@AuthenticationPrincipal User actor, @ModelAttribute AdminHistory.Filter filter,
                            @RequestParam(required=false) Outcome outcome,
                            @RequestParam(required=false) Order order) {
        return game.admin(actor, filter, outcome, order);
    }

    @DeleteMapping("/history")
    public AdminState clearAdminHistory(@AuthenticationPrincipal User actor) { return game.clearAdminHistory(actor); }

    @PutMapping
    public Settings configure(@AuthenticationPrincipal User actor, @Valid @RequestBody Settings request) {
        return game.configure(actor, request);
    }
}
