package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.AdminForceApplyRequest;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryStateDto;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryToggleRequest;
import com.arcx.ctfplatform.lottery.dto.AdminLotteryUpdateRequest;
import com.arcx.ctfplatform.lottery.dto.LotteryConfigDto;
import com.arcx.ctfplatform.lottery.dto.LotterySpinDto;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/lottery")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminLotteryController {

    private final LotteryService lotteryService;

    @GetMapping
    public ResponseEntity<AdminLotteryStateDto> getAdminState(@ModelAttribute AdminHistory.Filter filter) {
        return ResponseEntity.ok(lotteryService.getAdminState(filter));
    }

    @PutMapping
    public ResponseEntity<AdminLotteryStateDto> updateConfig(
            @Valid @RequestBody AdminLotteryUpdateRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(lotteryService.updateAdminConfig(request, currentUser));
    }

    @PatchMapping("/toggle")
    public ResponseEntity<LotteryConfigDto> toggleEnabled(
            @RequestBody AdminLotteryToggleRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(lotteryService.toggleEnabled(request, currentUser));
    }

    @GetMapping("/spins")
    public ResponseEntity<List<LotterySpinDto>> getSpins(
            @RequestParam(required = false) UUID studentId,
            @RequestParam(required = false) Integer limit
    ) {
        return ResponseEntity.ok(lotteryService.getAdminSpins(studentId, limit));
    }

    @PostMapping("/spins/{spinId}/force-apply")
    public ResponseEntity<LotterySpinDto> forceApplySpin(
            @PathVariable UUID spinId,
            @RequestBody(required = false) AdminForceApplyRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(lotteryService.forceApplyPendingSpin(spinId, request, currentUser));
    }
}
