package com.arcx.ctfplatform.poker;

import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@PreAuthorize("hasRole('STUDENT')")
@RequestMapping("/api/poker")
class PokerController {
    private final PokerService game;
    private final PokerExchange exchange;

    @GetMapping("/access")
    public PokerService.Access access(Authentication auth) { return game.access(auth); }

    @GetMapping
    public PokerService.State state(Authentication auth) { return game.state(auth); }

    @GetMapping("/profile")
    public PokerProfiles.Profile profile(Authentication auth) { return game.profile(auth, null); }

    @PutMapping("/profile")
    public PokerProfiles.Profile saveProfile(Authentication auth, @Valid @RequestBody PokerProfiles.Edit edit) {
        return game.profile(auth, edit);
    }

    @GetMapping("/profiles")
    public Map<UUID, PokerProfiles.PublicProfile> tableProfiles(Authentication auth) {
        return game.tableProfiles(auth);
    }

    @PostMapping
    public PokerService.State move(Authentication auth, @Valid @RequestBody PokerService.Command command) {
        game.command(auth, command);
        return game.state(auth);
    }

    @PutMapping("/tables/{id}/password")
    public void changePassword(Authentication auth, @PathVariable UUID id,
                               @Valid @RequestBody PokerService.TablePassword body) {
        game.changePassword(auth, id, body.password());
    }

    @GetMapping("/tables/{id}/chat")
    public List<PokerStore.ChatMessage> chat(Authentication auth, @PathVariable UUID id) {
        return game.chat(auth, id, null);
    }

    @PostMapping("/tables/{id}/chat")
    public List<PokerStore.ChatMessage> postChat(Authentication auth, @PathVariable UUID id,
            @Valid @RequestBody PokerService.ChatPost post) {
        return game.chat(auth, id, post);
    }

    @GetMapping("/wallet")
    public PokerExchange.View wallet(Authentication auth) { return exchange.wallet(auth); }

    @PostMapping("/wallet")
    public void transfer(Authentication auth, @Valid @RequestBody PokerExchange.Transfer transfer) {
        exchange.exchange(auth, transfer);
    }

    @GetMapping("/history")
    public List<PokerStore.Item> history(Authentication auth, @RequestParam(defaultValue = "0") int page) {
        return game.history(auth, page);
    }

    @GetMapping("/rates")
    public List<PokerStore.RatePoint> rateHistory(Authentication auth) { return game.rateHistory(auth); }

    @GetMapping("/leaders")
    public List<PokerStore.Leader> leaders(Authentication auth) { return game.leaders(auth); }
}

@RestController
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequestMapping("/api/admin/poker")
class PokerAdminController {
    private final PokerService game;
    private final PokerStore store;

    @GetMapping
    public PokerService.Admin admin() { return game.admin(); }

    @PutMapping
    public PokerService.Admin configure(@AuthenticationPrincipal User actor, @Valid @RequestBody PokerService.Change change) {
        game.configure(actor.getId(), change);
        return game.admin();
    }

    @GetMapping("/history")
    public List<PokerStore.Item> history(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "ALL") PokerStore.Journal journal,
            @RequestParam(required = false) UUID groupId, @RequestParam(required = false) UUID studentId,
            @RequestParam(required = false) PokerStore.Kind kind, @RequestParam(defaultValue = "false") boolean oldest) {
        return store.adminHistory(Math.max(0, page), journal, groupId, studentId, kind, oldest);
    }
}
