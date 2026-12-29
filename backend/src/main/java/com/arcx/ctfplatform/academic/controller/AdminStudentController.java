package com.arcx.ctfplatform.academic.controller;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.arcx.ctfplatform.academic.dto.AdminStudentAttemptDto;
import com.arcx.ctfplatform.academic.dto.StudentBulkActionRequest;
import com.arcx.ctfplatform.academic.dto.StudentResponse;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.academic.dto.StudentStatusUpdateRequest;
import com.arcx.ctfplatform.academic.dto.StudentCreateRequest;
import com.arcx.ctfplatform.academic.dto.StudentUpdateRequest;
import com.arcx.ctfplatform.academic.service.StudentImportService;
import com.arcx.ctfplatform.academic.service.StudentService;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;


import com.arcx.ctfplatform.users.entity.User;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

@RestController
@RequestMapping("/api/admin/students")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminStudentController {

    private final StudentImportService studentImportService;
    private final StudentService studentService;

    @PostMapping
    public ResponseEntity<StudentResponse> createStudent(
            @Valid @RequestBody StudentCreateRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(studentService.createStudent(request, user));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<StudentResponse> updateStudent(
            @PathVariable UUID id,
            @Valid @RequestBody StudentUpdateRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(studentService.updateStudent(id, request, user));
    }

    @PostMapping("/import")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<StudentImportService.ImportResultDto> importStudents(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "groupId", required = false) UUID groupId,
            @AuthenticationPrincipal User user) throws IOException {
        StudentImportService.ImportResultDto result = studentImportService.parseAndImportStudents(
                file.getInputStream(),
                file.getOriginalFilename(),
                groupId,
                user
        );
        return ResponseEntity.ok(result);
    }

    @GetMapping
    public ResponseEntity<Page<StudentResponse>> getStudents(
            @RequestParam(required = false) String firstName,
            @RequestParam(required = false) String lastName,
            @RequestParam(required = false) String studentCode,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) UUID flowId,
            @RequestParam(required = false) StudentStatus status,
            @PageableDefault(size = 10) Pageable pageable) {
        return ResponseEntity.ok(studentService.getStudents(
                firstName, lastName, studentCode, search, groupId, flowId, status, pageable));
    }

    @GetMapping("/{id}/attempts")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<List<AdminStudentAttemptDto>> getStudentAttempts(
            @PathVariable UUID id,
            @RequestParam(required = false) UUID taskId,
            @RequestParam(required = false) Boolean isCorrect,
            @RequestParam(required = false, defaultValue = "200") Integer limit) {
        return ResponseEntity.ok(studentService.getStudentAttempts(id, taskId, isCorrect, limit));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<StudentResponse> updateStudentStatus(
            @PathVariable UUID id,
            @Valid @RequestBody StudentStatusUpdateRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(studentService.updateStatus(id, request.status(), user));
    }

    @GetMapping("/pending-bindings")
    public ResponseEntity<Page<StudentResponse>> getPendingBindings(
            @PageableDefault(size = 10) Pageable pageable) {
        return ResponseEntity.ok(studentService.getPendingBindings(pageable));
    }

    @PostMapping("/{id}/approve-binding")
    public ResponseEntity<Void> approveBinding(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user) {
        studentService.approveBinding(id, user);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/{id}/reject-binding")
    public ResponseEntity<Void> rejectBinding(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user) {
        studentService.rejectBinding(id, user);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/bulk")
    public ResponseEntity<BulkActionResponse> bulkAction(
            @Valid @RequestBody StudentBulkActionRequest request,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(studentService.bulkAction(request, user));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<Void> deleteStudent(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user) {
        studentService.deleteStudent(id, user);
        return ResponseEntity.ok().build();
    }
}
