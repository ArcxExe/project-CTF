package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.service.DodepAccessService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class DodepAccessController {
    private final DodepAccessService access;

    public record Access(@NotNull Boolean enabled) {}

    @GetMapping("/api/dodep/access")
    public Access status() {
        return new Access(access.isEnabled());
    }

    @PutMapping("/api/admin/dodep/access")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public Access update(@Valid @RequestBody Access request, Authentication auth) {
        access.setEnabled(request.enabled(), auth);
        return status();
    }
}
