package com.arcx.ctfplatform.wrapped.controller;

import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigUpdateRequest;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto;
import com.arcx.ctfplatform.wrapped.service.WrappedConfigService;
import com.arcx.ctfplatform.wrapped.service.WrappedService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/wrapped")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminWrappedController {

    private final WrappedService wrappedService;
    private final WrappedConfigService configService;

    @GetMapping("/config")
    public ResponseEntity<WrappedConfigDto> getConfig() {
        return ResponseEntity.ok(configService.getConfig());
    }

    @PutMapping("/config")
    public ResponseEntity<WrappedConfigDto> updateConfig(
            @RequestBody WrappedConfigUpdateRequest request,
            @AuthenticationPrincipal User currentUser
    ) {
        return ResponseEntity.ok(configService.updateConfig(request, currentUser));
    }

    @GetMapping("/hall-of-fame")
    public ResponseEntity<WrappedHallOfFameDto> getHallOfFame(
            @RequestParam(required = false) UUID flowId,
            @RequestParam(required = false) UUID groupId
    ) {
        return ResponseEntity.ok(wrappedService.getHallOfFame(flowId, groupId));
    }

    @GetMapping("/students/{studentId}")
    public ResponseEntity<WrappedReportDto> getStudentWrapped(@PathVariable UUID studentId) {
        return ResponseEntity.ok(wrappedService.getStudentWrappedForAdmin(studentId));
    }
}
