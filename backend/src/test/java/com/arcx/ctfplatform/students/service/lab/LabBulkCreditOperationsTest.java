package com.arcx.ctfplatform.students.service.lab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.students.controller.lab.AdminLabsController;
import com.arcx.ctfplatform.students.dto.lab.LabBulkCreditRequest;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;

class LabBulkCreditOperationsTest {

    @Test
    void bulkCreditWithoutScoreMarksLabAcceptedAndSkipsAlreadyAcceptedOrMissing() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        StudentLabRepository labRepo = mock(StudentLabRepository.class);
        LabScoreRepository scoreRepo = mock(LabScoreRepository.class);
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        LabScoreService labScoreService = mock(LabScoreService.class);
        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "admin"));

        StudentLabManagementService service = new StudentLabManagementService(
                studentRepo, labRepo, scoreRepo, historyRepo, labScoreService
        );

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).firstName("Иван").lastName("Иванов").build();
        Student s2 = Student.builder().id(s2Id).firstName("Пётр").lastName("Петров").build();
        StudentLab alreadyAccepted = StudentLab.builder().student(s2).labNumber(1).isAccepted(true).score(8.0).build();

        when(studentRepo.findByIdWithAcademicGroup(s1Id)).thenReturn(Optional.of(s1));
        when(studentRepo.findByIdWithAcademicGroup(s2Id)).thenReturn(Optional.of(s2));
        when(studentRepo.findByIdWithAcademicGroup(missingId)).thenReturn(Optional.empty());
        when(studentRepo.findById(missingId)).thenReturn(Optional.empty());
        when(labRepo.findByStudentIdAndLabNumber(s1Id, 1)).thenReturn(Optional.empty());
        when(labRepo.findByStudentIdAndLabNumber(s2Id, 1)).thenReturn(Optional.of(alreadyAccepted));
        when(labRepo.findAllByStudentId(s1Id)).thenReturn(List.of());
        when(scoreRepo.findByStudentId(s1Id)).thenReturn(Optional.of(LabScore.builder().student(s1).build()));
        when(labRepo.save(any(StudentLab.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkActionResponse resp = service.bulkCreditLab(new LabBulkCreditRequest(
                List.of(s1Id, s2Id, missingId), 1, null, "Зачёт по защите"
        ));

        assertThat(resp.updatedCount()).isEqualTo(1);
        assertThat(resp.skippedCount()).isEqualTo(2);
        assertThat(resp.errors()).hasSize(1);
        verify(labScoreService).recordLabHistory(
                eq(s1), eq(1), eq(LabHistorySource.ADMIN_CREDIT),
                eq(0.0), eq(0.0), eq(0.0), eq(false), eq(true),
                eq("Зачёт по защите"), any(), eq("admin")
        );
        verify(labScoreService).broadcastAfterBulkUpdate();
    }

    @Test
    void bulkCreditWithScoreValidatesBoundsAndDelegatesToRecordLab() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        StudentLabRepository labRepo = mock(StudentLabRepository.class);
        LabScoreRepository scoreRepo = mock(LabScoreRepository.class);
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        LabScoreService labScoreService = mock(LabScoreService.class);
        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "admin"));

        StudentLabManagementService service = new StudentLabManagementService(
                studentRepo, labRepo, scoreRepo, historyRepo, labScoreService
        );

        UUID s1Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).firstName("Иван").lastName("Иванов").build();
        when(studentRepo.findByIdWithAcademicGroup(s1Id)).thenReturn(Optional.of(s1));

        // Lab 1 max is 10.0 (8 + 2)
        assertThatThrownBy(() -> service.bulkCreditLab(new LabBulkCreditRequest(
                List.of(s1Id), 1, 15.0, "too high"
        ))).isInstanceOf(IllegalArgumentException.class);

        BulkActionResponse resp = service.bulkCreditLab(new LabBulkCreditRequest(
                List.of(s1Id), 1, 9.5, "Отлично"
        ));
        assertThat(resp.updatedCount()).isEqualTo(1);
        verify(labScoreService).recordLab(
                s1Id, 1, 9.5, true, LabHistorySource.ADMIN_CREDIT, "Отлично"
        );
    }

    @Test
    void controllerDelegatesBulkCreditEndpoint() {
        StudentLabManagementService managementService = mock(StudentLabManagementService.class);
        AdminLabsController controller = new AdminLabsController(managementService);
        LabBulkCreditRequest req = new LabBulkCreditRequest(List.of(UUID.randomUUID()), 2, 10.0, "ok");
        BulkActionResponse expected = new BulkActionResponse(1, 0, List.of());
        when(managementService.bulkCreditLab(req)).thenReturn(expected);

        ResponseEntity<BulkActionResponse> resp = controller.bulkCredit(req);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resp.getBody()).isEqualTo(expected);
    }
}
