package com.arcx.ctfplatform.modifiers.controller;

import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetRequest;
import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetResponse;
import com.arcx.ctfplatform.modifiers.dto.RedeemPromoCodeResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentPromoStateDto;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.service.PromoCodeService;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/promo-codes")
@RequiredArgsConstructor
public class PromoCodeController {

    private final PromoCodeService promoCodeService;

    public record ClaimRequest(String code) {}

    @GetMapping("/my-state")
    public ResponseEntity<StudentPromoStateDto> getMyState(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(promoCodeService.getStudentState(user.getId()));
    }

    @PostMapping("/claim")
    public ResponseEntity<PromoCode> claimPromoCode(
            @RequestBody ClaimRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(promoCodeService.claimCode(user.getId(), request.code()));
    }

    @PostMapping("/redeem")
    public ResponseEntity<RedeemPromoCodeResponse> redeemPromoCode(
            @RequestBody ClaimRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(promoCodeService.redeemCode(user.getId(), request.code()));
    }

    @PostMapping("/claims/{claimId}/apply-target")
    public ResponseEntity<ApplyPromoTargetResponse> applyTarget(
            @PathVariable UUID claimId,
            @RequestBody ApplyPromoTargetRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(promoCodeService.applyTarget(user.getId(), claimId, request));
    }
}
