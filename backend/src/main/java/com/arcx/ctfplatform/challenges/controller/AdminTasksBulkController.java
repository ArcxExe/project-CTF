package com.arcx.ctfplatform.challenges.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.challenges.dto.TaskBulkActionRequest;
import com.arcx.ctfplatform.challenges.service.CtfTaskService;
import com.arcx.ctfplatform.common.response.BulkActionResponse;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/admin/tasks")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminTasksBulkController {

    private final CtfTaskService ctfTaskService;

    @PostMapping("/bulk")
    public ResponseEntity<BulkActionResponse> bulkAction(@Valid @RequestBody TaskBulkActionRequest request) {
        return ResponseEntity.ok(ctfTaskService.bulkAction(request));
    }
}
