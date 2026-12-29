package com.arcx.ctfplatform.challenges.controller;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.arcx.ctfplatform.challenges.dto.CtfTaskRequest;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.dto.TaskMaterialContentResponse;
import com.arcx.ctfplatform.challenges.service.CtfTaskImportService;
import com.arcx.ctfplatform.challenges.service.CtfTaskService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/challenges")
@RequiredArgsConstructor
public class AdminCtfTaskController {

    private final CtfTaskService ctfTaskService;
    private final CtfTaskImportService ctfTaskImportService;

    @GetMapping
    public ResponseEntity<List<CtfTaskResponse>> getAllTasks() {
        if (!isAdminOrInstructor()) {
            return ResponseEntity.ok(ctfTaskService.getStudentVisibleTasks());
        }
        return ResponseEntity.ok(ctfTaskService.getAllTasks());
    }

    @GetMapping("/{id}")
    public ResponseEntity<CtfTaskResponse> getTaskById(
            @PathVariable UUID id,
            @RequestParam(required = false) UUID competitionId) {
        if (!isAdminOrInstructor()) {
            return ResponseEntity.ok(ctfTaskService.getStudentVisibleTaskById(id, competitionId));
        }
        return ResponseEntity.ok(ctfTaskService.getTaskById(id, competitionId));
    }

    @GetMapping("/{taskId}/materials/{materialId}/content")
    public ResponseEntity<TaskMaterialContentResponse> getTaskMaterialContent(
            @PathVariable UUID taskId,
            @PathVariable UUID materialId,
            @RequestParam(required = false) UUID competitionId
    ) {
        return ResponseEntity.ok(
                ctfTaskService.getAttachedMaterialContent(taskId, materialId, competitionId)
        );
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<CtfTaskResponse> createTask(@Valid @RequestBody CtfTaskRequest request) {
        CtfTaskResponse response = ctfTaskService.createTask(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<CtfTaskResponse> updateTask(@PathVariable UUID id, @Valid @RequestBody CtfTaskRequest request) {
        return ResponseEntity.ok(ctfTaskService.updateTask(id, request));
    }

    @GetMapping("/{id}/flag")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<java.util.Map<String, Object>> getTaskFlag(@PathVariable UUID id) {
        return ResponseEntity.ok(ctfTaskService.getTaskAdminSecrets(id));
    }

    @PostMapping("/import")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<CtfTaskImportService.TaskImportResultDto> importTasks(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "dryRun", defaultValue = "false") boolean dryRun,
            @RequestParam(value = "competitionId", required = false) UUID competitionId
    ) throws IOException {
        return ResponseEntity.ok(
                ctfTaskImportService.importTasks(file.getInputStream(), file.getOriginalFilename(), dryRun, competitionId)
        );
    }

    @GetMapping("/import-template")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<byte[]> downloadImportTemplate() {
        byte[] bytes = ctfTaskImportService.exportTemplateXlsx();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ctf_tasks_template.xlsx\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(bytes);
    }

    @GetMapping("/export")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<byte[]> exportTasks() {
        byte[] bytes = ctfTaskImportService.exportTasksXlsx();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ctf_tasks_bank.xlsx\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(bytes);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<Void> deleteTask(@PathVariable UUID id) {
        ctfTaskService.deleteTask(id);
        return ResponseEntity.noContent().build();
    }

    private boolean isAdminOrInstructor() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return false;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getRole() == Role.ADMIN || u.getRole() == Role.INSTRUCTOR;
        }
        return auth.getAuthorities().stream().anyMatch(a -> {
            String r = a.getAuthority();
            return "ROLE_ADMIN".equals(r) || "ADMIN".equals(r)
                    || "ROLE_INSTRUCTOR".equals(r) || "INSTRUCTOR".equals(r);
        });
    }

    @PostMapping("/{id}/clone")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<CtfTaskResponse> cloneTask(@PathVariable UUID id) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ctfTaskService.cloneTask(id));
    }
}
