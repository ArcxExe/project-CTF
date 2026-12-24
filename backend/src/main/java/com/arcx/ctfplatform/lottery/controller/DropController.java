package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.DropDto.*;
import com.arcx.ctfplatform.lottery.service.DropService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/lottery/drop")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class DropController {
    private final DropService drop;

    @GetMapping("/access")
    public Access access(Authentication auth) { return drop.access(auth); }

    @GetMapping("/feed")
    public Feed feed(Authentication auth) { return drop.feed(auth); }

    @GetMapping("/artwork/{imageId}")
    @PreAuthorize("hasAnyRole('STUDENT','ADMIN','INSTRUCTOR')")
    public ResponseEntity<Artwork> artwork(Authentication auth, @PathVariable UUID imageId) {
        return drop.artwork(auth,imageId)
                .map(body -> ResponseEntity.ok()
                        .header(HttpHeaders.CACHE_CONTROL, "private, max-age=31536000, immutable")
                        .body(body))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping
    public State state(Authentication auth) { return drop.state(auth); }

    @PostMapping("/open")
    public State open(Authentication auth, @Valid @RequestBody Open request) { return drop.open(auth,request); }

    @PostMapping("/choose")
    public State choose(Authentication auth, @Valid @RequestBody Choice request) { return drop.choose(auth,request); }
}

@RestController
@RequestMapping("/api/admin/lottery/drop")
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequiredArgsConstructor
class DropAdminController {
    private final DropService drop;

    @GetMapping
    public Config config() { return drop.adminConfig(); }

    @GetMapping("/roster")
    public Roster roster() { return drop.roster(); }

    @GetMapping("/icons/{imageId}/source")
    public ResponseEntity<IconSource> iconSource(@PathVariable UUID imageId) {
        return ResponseEntity.of(drop.iconSource(imageId));
    }

    @DeleteMapping("/feed")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void clearFeed(@AuthenticationPrincipal User actor) {
        drop.clearFeed(actor);
    }

    @PutMapping
    public Config configure(@AuthenticationPrincipal User actor, @Valid @RequestBody Config request) {
        return drop.configure(actor,request);
    }
}
