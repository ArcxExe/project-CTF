package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.service.DuelService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
@PreAuthorize("hasRole('STUDENT')")
public class DuelController {
    private final DuelService duels;

    public record Move(@NotNull UUID accountId, UUID cursor,
                       @NotNull @Pattern(regexp = "start|next|self|opponent|[0-7]") String action) {}

    @PostMapping("/api/lottery/duel")
    public DuelService.Reply play(@AuthenticationPrincipal User user, @Valid @RequestBody Move move) {
        if (!user.getId().equals(move.accountId())) throw new AccessDeniedException("Аккаунт изменился");
        return duels.play(user.getId(), move.cursor(), move.action());
    }
}
