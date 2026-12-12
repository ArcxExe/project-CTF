package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.LotteryApplyTargetRequest;
import com.arcx.ctfplatform.lottery.dto.LotterySpinRequest;
import com.arcx.ctfplatform.lottery.dto.LotterySpinResultDto;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryStateDto;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/lottery")
@RequiredArgsConstructor
public class LotteryController {

    private final LotteryService lotteryService;

    @GetMapping("/state")
    public ResponseEntity<StudentLotteryStateDto> getState(Authentication authentication) {
        return ResponseEntity.ok(lotteryService.getStudentState(authentication));
    }

    @PostMapping("/spin")
    public ResponseEntity<LotterySpinResultDto> spin(
            Authentication authentication,
            @Valid @RequestBody LotterySpinRequest request
    ) {
        return ResponseEntity.ok(lotteryService.spin(authentication, request));
    }

    @PostMapping("/spins/{spinId}/apply")
    public ResponseEntity<LotterySpinResultDto> applyTarget(
            Authentication authentication,
            @PathVariable UUID spinId,
            @Valid @RequestBody LotteryApplyTargetRequest request
    ) {
        return ResponseEntity.ok(lotteryService.applyPendingTarget(authentication, spinId, request));
    }
}
