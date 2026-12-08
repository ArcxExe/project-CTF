package com.arcx.ctfplatform.academic.controller;

import com.arcx.ctfplatform.academic.dto.CourseSettingsResponse;
import com.arcx.ctfplatform.academic.dto.UpdateCourseSettingsRequest;
import com.arcx.ctfplatform.academic.service.CourseSettingsService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class GradingSettingsController {

    private final CourseSettingsService courseSettingsService;
    private final LeaderboardService leaderboardService;

    public GradingSettingsController(CourseSettingsService courseSettingsService) {
        this(courseSettingsService, null);
    }

    @Autowired
    public GradingSettingsController(
            CourseSettingsService courseSettingsService,
            @Autowired(required = false) LeaderboardService leaderboardService
    ) {
        this.courseSettingsService = courseSettingsService;
        this.leaderboardService = leaderboardService;
    }

    @GetMapping("/grading-settings")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<CourseSettingsResponse> getSettings() {
        return ResponseEntity.ok(courseSettingsService.getSettings());
    }

    @PutMapping("/admin/grading-settings")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<CourseSettingsResponse> updateSettings(
            @Valid @RequestBody UpdateCourseSettingsRequest request,
            @AuthenticationPrincipal User user
    ) {
        CourseSettingsResponse updated = courseSettingsService.updateCtfNorm(request.ctfNorm(), user);
        if (leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
        return ResponseEntity.ok(updated);
    }
}
