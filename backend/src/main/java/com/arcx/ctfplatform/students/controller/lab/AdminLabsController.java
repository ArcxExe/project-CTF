package com.arcx.ctfplatform.students.controller.lab;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.students.dto.lab.AcceptAllScoredLabsRequest;
import com.arcx.ctfplatform.students.dto.lab.AdminStudentLabSummaryDto;
import com.arcx.ctfplatform.students.dto.lab.LabBulkCreditRequest;
import com.arcx.ctfplatform.students.dto.lab.LabCreditUpdateRequest;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/labs")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminLabsController {

    private final StudentLabManagementService studentLabManagementService;

    @GetMapping("/students")
    public ResponseEntity<List<AdminStudentLabSummaryDto>> getStudents(
            @RequestParam(required = false) UUID groupId
    ) {
        return ResponseEntity.ok(studentLabManagementService.getAdminStudentsSummary(groupId));
    }

    @GetMapping("/students/{studentId}")
    public ResponseEntity<StudentLabsOverviewDto> getStudentLabs(@PathVariable UUID studentId) {
        return ResponseEntity.ok(studentLabManagementService.getStudentLabsOverviewForAdmin(studentId));
    }

    @PutMapping("/students/{studentId}/labs/{labNumber}/credit")
    public ResponseEntity<StudentLabsOverviewDto> updateLabCredit(
            @PathVariable UUID studentId,
            @PathVariable int labNumber,
            @Valid @RequestBody LabCreditUpdateRequest request
    ) {
        if (labNumber < 1 || labNumber > 8) {
            return ResponseEntity.badRequest().build();
        }
        String reason = request != null ? request.reason() : null;
        boolean accepted = request != null && Boolean.TRUE.equals(request.accepted());
        return ResponseEntity.ok(studentLabManagementService.updateLabCredit(studentId, labNumber, accepted, reason));
    }

    @PostMapping("/students/{studentId}/accept-all-scored")
    public ResponseEntity<StudentLabsOverviewDto> acceptAllScored(
            @PathVariable UUID studentId,
            @Valid @RequestBody(required = false) AcceptAllScoredLabsRequest request
    ) {
        String reason = request != null ? request.reason() : null;
        return ResponseEntity.ok(studentLabManagementService.acceptAllScoredLabs(studentId, reason));
    }

    @PostMapping("/bulk-credit")
    public ResponseEntity<BulkActionResponse> bulkCredit(
            @Valid @RequestBody LabBulkCreditRequest request
    ) {
        return ResponseEntity.ok(studentLabManagementService.bulkCreditLab(request));
    }
}
