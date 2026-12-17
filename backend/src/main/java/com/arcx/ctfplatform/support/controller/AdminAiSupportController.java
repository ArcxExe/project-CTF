package com.arcx.ctfplatform.support.controller;

import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsResponse;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsUpdateRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestResponse;
import com.arcx.ctfplatform.support.service.AiSupportSettingsService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin and instructor endpoints for configuring AI support settings and testing LLM connectivity.
 */
@RestController
@RequestMapping("/api/admin/ai-support")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminAiSupportController {

    private final AiSupportSettingsService settingsService;

    @GetMapping("/settings")
    public ResponseEntity<AdminAiSupportSettingsResponse> getSettings() {
        return ResponseEntity.ok(settingsService.getAdminSettings());
    }

    @PutMapping("/settings")
    public ResponseEntity<AdminAiSupportSettingsResponse> updateSettings(
            @Valid @RequestBody AdminAiSupportSettingsUpdateRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(settingsService.updateSettings(request, currentUser));
    }

    @PostMapping("/test")
    public ResponseEntity<AdminAiSupportTestResponse> testConnection(
            @Valid @RequestBody(required = false) AdminAiSupportTestRequest request
    ) {
        return ResponseEntity.ok(settingsService.testConnection(request));
    }
}
