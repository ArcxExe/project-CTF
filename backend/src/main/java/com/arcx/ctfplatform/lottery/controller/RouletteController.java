package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.RouletteDto.*;
import com.arcx.ctfplatform.lottery.service.RouletteService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
public class RouletteController {
    private final RouletteService roulette;

    @GetMapping("/api/lottery/roulette/access")
    @PreAuthorize("hasRole('STUDENT')")
    public Access access(Authentication auth) {
        return roulette.access(auth);
    }

    @GetMapping("/api/lottery/roulette")
    public State state(Authentication auth) {
        return roulette.state(auth);
    }

    @DeleteMapping("/api/lottery/roulette/history")
    public State clearHistory(Authentication auth) {
        return roulette.clearHistory(auth);
    }

    @PostMapping("/api/lottery/roulette/spin")
    public State spin(Authentication auth, @Valid @RequestBody SpinRequest request) {
        return roulette.spin(auth, request);
    }

    @PostMapping("/api/lottery/roulette/transfer")
    public State transfer(Authentication auth, @Valid @RequestBody Transfer request) {
        return roulette.transfer(auth, request);
    }

    @GetMapping("/api/admin/lottery/roulette")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState admin(@AuthenticationPrincipal User actor, @ModelAttribute AdminHistory.Filter filter) {
        return roulette.admin(actor, filter);
    }

    @DeleteMapping("/api/admin/lottery/roulette/history")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState clearAdminHistory(@AuthenticationPrincipal User actor) {
        return roulette.clearAdminHistory(actor);
    }

    @PutMapping("/api/admin/lottery/roulette")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public AdminState configure(@AuthenticationPrincipal User actor, @Valid @RequestBody Settings settings) {
        return roulette.configure(actor, settings);
    }
}
