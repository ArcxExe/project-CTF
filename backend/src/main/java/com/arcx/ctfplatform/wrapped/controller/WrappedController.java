package com.arcx.ctfplatform.wrapped.controller;

import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedStatusDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedTelegramSendResponse;
import com.arcx.ctfplatform.wrapped.service.WrappedService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/wrapped")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class WrappedController {

    private final WrappedService wrappedService;

    @GetMapping("/status")
    public ResponseEntity<WrappedStatusDto> getStatus(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(wrappedService.getStatus(currentUser));
    }

    @GetMapping("/me")
    public ResponseEntity<WrappedReportDto> getMyWrapped(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(wrappedService.getMyWrapped(currentUser));
    }

    @PostMapping("/me/send-telegram")
    public ResponseEntity<WrappedTelegramSendResponse> sendToTelegram(@AuthenticationPrincipal User currentUser) {
        WrappedTelegramSendResponse response = wrappedService.sendToTelegram(currentUser);
        if (!response.queued() && response.retryAfterSeconds() > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(response.retryAfterSeconds()))
                    .body(response);
        }
        return ResponseEntity.ok(response);
    }
}
