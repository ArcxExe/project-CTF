package com.arcx.ctfplatform.academic.controller;

import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse;
import com.arcx.ctfplatform.academic.service.StudentDashboardService;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/student/dashboard")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class StudentDashboardController {

    private final StudentDashboardService studentDashboardService;

    @GetMapping
    public ResponseEntity<StudentDashboardResponse> getDashboard(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(studentDashboardService.getDashboard(user));
    }
}
