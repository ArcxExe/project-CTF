package com.arcx.ctfplatform.students.controller.lab;

import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/labs")
@RequiredArgsConstructor
public class StudentLabsController {

    private final LabScoreService labScoreService;
    private final StudentLabManagementService studentLabManagementService;

    @GetMapping("/me")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<StudentLabsOverviewDto> getMyLabs(Authentication auth) {
        UUID studentId = labScoreService.resolveStudentIdForAuth(auth);
        if (studentId == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(studentLabManagementService.getStudentLabsOverviewForStudent(studentId));
    }
}
