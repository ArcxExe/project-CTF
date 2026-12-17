package com.arcx.ctfplatform.support.controller;

import com.arcx.ctfplatform.support.dto.SupportChatStateResponse;
import com.arcx.ctfplatform.support.dto.SupportSendMessageRequest;
import com.arcx.ctfplatform.support.dto.SupportSendMessageResponse;
import com.arcx.ctfplatform.support.service.AiSupportChatService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Authenticated endpoints for the AI support chat widget.
 */
@RestController
@RequestMapping("/api/support/chat")
@PreAuthorize("isAuthenticated()")
@RequiredArgsConstructor
public class SupportChatController {

    private final AiSupportChatService chatService;

    @GetMapping
    public ResponseEntity<SupportChatStateResponse> getChatState(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(chatService.getChatState(currentUser));
    }

    @PostMapping("/messages")
    public ResponseEntity<SupportSendMessageResponse> sendMessage(
            @AuthenticationPrincipal User currentUser,
            @Valid @RequestBody SupportSendMessageRequest request
    ) {
        return ResponseEntity.ok(chatService.sendMessage(currentUser, request.content()));
    }

    @DeleteMapping("/messages")
    public ResponseEntity<Void> clearChat(@AuthenticationPrincipal User currentUser) {
        chatService.clearChat(currentUser);
        return ResponseEntity.noContent().build();
    }
}
