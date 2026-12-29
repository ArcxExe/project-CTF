package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.service.DodepThemeService;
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
@RequestMapping("/api/lottery/theme")
@PreAuthorize("hasRole('STUDENT')")
public class DodepThemeController {
    private final DodepThemeService themes;

    public record State(UUID accountId, String theme) {}

    public record Choice(@NotNull UUID accountId, @NotNull @Pattern(regexp = "classic|night") String theme) {
        // A different account may have signed in through another tab.
        void checkSession(User user) {
            if (!user.getId().equals(accountId)) throw new AccessDeniedException("Аккаунт изменился");
        }
    }

    @GetMapping
    public State current(@AuthenticationPrincipal User user) {
        return new State(user.getId(), themes.current(user.getId()));
    }

    // Older clients may still submit local wins. Never accept an unlock from a client.
    @PostMapping("/unlock")
    public void rejectLegacyUnlock() {
        throw new AccessDeniedException("Тема открывается только по результату дуэли");
    }

    @PutMapping
    public State select(@AuthenticationPrincipal User user, @Valid @RequestBody Choice choice) {
        choice.checkSession(user);
        themes.select(user.getId(), choice.theme());
        return new State(user.getId(), choice.theme());
    }
}
