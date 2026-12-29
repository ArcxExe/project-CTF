package com.arcx.ctfplatform.challenges.hints;

import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class TaskHintController {

    private final TaskHintService taskHintService;

    @GetMapping("/api/admin/tasks/{taskId}/hints")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public List<AdminTaskHintResponse> listAdminHints(@PathVariable UUID taskId) {
        return taskHintService.listAdminHints(taskId);
    }

    @PostMapping("/api/admin/tasks/{taskId}/hints")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public ResponseEntity<AdminTaskHintResponse> createHint(
            @PathVariable UUID taskId,
            @Valid @RequestBody AdminTaskHintRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(taskHintService.createHint(taskId, request));
    }

    @PutMapping("/api/admin/tasks/{taskId}/hints/{hintId}")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public AdminTaskHintResponse updateHint(
            @PathVariable UUID taskId,
            @PathVariable UUID hintId,
            @Valid @RequestBody AdminTaskHintRequest request
    ) {
        return taskHintService.updateHint(taskId, hintId, request);
    }

    @DeleteMapping("/api/admin/tasks/{taskId}/hints/{hintId}")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public ResponseEntity<Void> deleteHint(
            @PathVariable UUID taskId,
            @PathVariable UUID hintId
    ) {
        taskHintService.deleteHint(taskId, hintId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/challenges/{taskId}/hints")
    @PreAuthorize("isAuthenticated()")
    public List<StudentTaskHintResponse> listStudentHints(
            @AuthenticationPrincipal User user,
            @PathVariable UUID taskId
    ) {
        return taskHintService.listStudentHints(user.getId(), taskId);
    }

    @PostMapping("/api/challenges/{taskId}/hints/{hintId}/unlock")
    @PreAuthorize("isAuthenticated()")
    public StudentTaskHintResponse unlockHint(
            @AuthenticationPrincipal User user,
            @PathVariable UUID taskId,
            @PathVariable UUID hintId
    ) {
        return taskHintService.unlockHint(user.getId(), taskId, hintId);
    }
}
