package com.arcx.ctfplatform.lottery.controller;

import com.arcx.ctfplatform.lottery.dto.LotteryRatingGameFilter;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingResponseDto;
import com.arcx.ctfplatform.lottery.service.LotteryRatingService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class LotteryRatingController {

    private final LotteryRatingService lotteryRatingService;

    @GetMapping("/api/lottery/rating")
    public ResponseEntity<LotteryRatingResponseDto> getStudentRating(
            @RequestParam(name = "game", defaultValue = "ALL") String game,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                lotteryRatingService.getRating(LotteryRatingGameFilter.parse(game), authentication)
        );
    }

    @GetMapping("/api/admin/lottery/rating")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<LotteryRatingResponseDto> getAdminRating(
            @RequestParam(name = "game", defaultValue = "ALL") String game,
            Authentication authentication
    ) {
        return ResponseEntity.ok(
                lotteryRatingService.getRating(LotteryRatingGameFilter.parse(game), authentication)
        );
    }
}
