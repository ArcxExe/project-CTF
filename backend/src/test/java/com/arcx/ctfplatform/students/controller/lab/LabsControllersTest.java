package com.arcx.ctfplatform.students.controller.lab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;

import com.arcx.ctfplatform.students.dto.lab.LabCreditUpdateRequest;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.students.service.lab.StudentLabManagementService;

class LabsControllersTest {

    @Test
    @DisplayName("GET /api/labs/me returns 404 when resolveStudentIdForAuth returns null and 200 when active")
    void getMyLabsReturns404ForUnboundOrBlockedAnd200ForActive() {
        LabScoreService labScoreService = mock(LabScoreService.class);
        StudentLabManagementService managementService = mock(StudentLabManagementService.class);
        StudentLabsController controller = new StudentLabsController(labScoreService, managementService);

        Authentication auth = mock(Authentication.class);
        when(labScoreService.resolveStudentIdForAuth(auth)).thenReturn(null);
        ResponseEntity<StudentLabsOverviewDto> unboundResp = controller.getMyLabs(auth);
        assertThat(unboundResp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        UUID sid = UUID.randomUUID();
        StudentLabsOverviewDto dto = new StudentLabsOverviewDto(
                sid, "Иванов Иван", "S1", null, "", "active",
                0.0, 143.0, 0.0, 0, 0, 8, false, List.of()
        );
        when(labScoreService.resolveStudentIdForAuth(auth)).thenReturn(sid);
        when(managementService.getStudentLabsOverviewForStudent(sid)).thenReturn(dto);
        ResponseEntity<StudentLabsOverviewDto> activeResp = controller.getMyLabs(auth);
        assertThat(activeResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(activeResp.getBody()).isEqualTo(dto);
    }

    @Test
    @DisplayName("PUT /api/admin/labs/students/{studentId}/labs/9/credit returns 400 for invalid labNumber")
    void updateLabCreditReturns400ForInvalidLabNumber() {
        StudentLabManagementService managementService = mock(StudentLabManagementService.class);
        AdminLabsController controller = new AdminLabsController(managementService);

        ResponseEntity<StudentLabsOverviewDto> resp = controller.updateLabCredit(
                UUID.randomUUID(), 9, new LabCreditUpdateRequest(true, "test")
        );
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
