package com.arcx.ctfplatform.modifiers.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.modifiers.dto.AdminScoreAdjustmentHistoryResponse;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentHistoryFilter;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentRequest;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentCtfBalanceResponse;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.service.AdminScoreAdjustmentService;
import com.arcx.ctfplatform.modifiers.service.ScoreAdjustmentService;
import com.arcx.ctfplatform.users.entity.User;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/score-adjustments")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminScoreAdjustmentController {

    private final ScoreAdjustmentService scoreAdjustmentService;
    private final AdminScoreAdjustmentService adminScoreAdjustmentService;
    private final IMapping<ScoreAdjustment, ScoreAdjustmentResponse> scoreAdjustmentMapper;

    @GetMapping
    public ResponseEntity<AdminScoreAdjustmentHistoryResponse> getHistory(
            @ModelAttribute ScoreAdjustmentHistoryFilter filter) {
        return ResponseEntity.ok(adminScoreAdjustmentService.getHistory(filter));
    }

    @GetMapping("/balance")
    public ResponseEntity<StudentCtfBalanceResponse> getStudentBalance(
            @RequestParam UUID studentId,
            @RequestParam(required = false) UUID competitionId) {
        return ResponseEntity.ok(adminScoreAdjustmentService.getStudentBalance(studentId, competitionId));
    }

    @PostMapping
    public ResponseEntity<ScoreAdjustmentResponse> createAdjustment(
            @Valid @RequestBody ScoreAdjustmentRequest request,
            @AuthenticationPrincipal User actor) {
        ScoreAdjustment adjustment = scoreAdjustmentService.createAdjustment(
                request.studentId(),
                request.competitionId(),
                request.points(),
                request.reason(),
                actor != null ? actor.getId() : null
        );
        return ResponseEntity.ok(scoreAdjustmentMapper.mapping(adjustment));
    }
}
