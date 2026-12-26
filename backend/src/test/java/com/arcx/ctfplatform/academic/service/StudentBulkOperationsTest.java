package com.arcx.ctfplatform.academic.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.arcx.ctfplatform.academic.controller.AdminStudentController;
import com.arcx.ctfplatform.academic.dto.StudentBulkActionRequest;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;

class StudentBulkOperationsTest {

    @SuppressWarnings("unchecked")
    private StudentService createService(
            StudentRepository studentRepo,
            AcademicGroupRepository groupRepo,
            UserRepository userRepo
    ) {
        return new StudentService(studentRepo, groupRepo, userRepo, mock(IMapping.class));
    }

    @Test
    void changeGroupValidatesAndMovesStudents() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        StudentService service = createService(studentRepo, groupRepo, userRepo);

        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("ИБ-201").build();
        UUID s1Id = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).studentCode("ST1").status(StudentStatus.ACTIVE).build();

        when(groupRepo.findById(groupId)).thenReturn(Optional.of(group));
        when(studentRepo.findById(s1Id)).thenReturn(Optional.of(s1));
        when(studentRepo.findById(missingId)).thenReturn(Optional.empty());
        when(studentRepo.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThatThrownBy(() -> service.bulkAction(new StudentBulkActionRequest(
                List.of(s1Id), StudentBulkActionRequest.Action.CHANGE_GROUP, null
        ), null)).isInstanceOf(IllegalArgumentException.class);

        BulkActionResponse resp = service.bulkAction(new StudentBulkActionRequest(
                List.of(s1Id, missingId), StudentBulkActionRequest.Action.CHANGE_GROUP, groupId
        ), null);
        assertThat(resp.updatedCount()).isEqualTo(1);
        assertThat(resp.skippedCount()).isEqualTo(1);
        assertThat(s1.getAcademicGroup()).isEqualTo(group);
    }

    @Test
    void blockAndUnblockSyncLinkedUsersAndSkipPendingBinding() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        StudentService service = createService(studentRepo, groupRepo, userRepo);

        UUID userId = UUID.randomUUID();
        User linkedUser = User.builder().id(userId).role(Role.STUDENT).status(UserStatus.ACTIVE).build();
        UUID s1Id = UUID.randomUUID();
        UUID pendingId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(userId).studentCode("ST1").status(StudentStatus.ACTIVE).build();
        Student pending = Student.builder().id(pendingId).studentCode("ST2").status(StudentStatus.PENDING_BINDING_VERIFICATION).build();

        when(studentRepo.findById(s1Id)).thenReturn(Optional.of(s1));
        when(studentRepo.findById(pendingId)).thenReturn(Optional.of(pending));
        when(userRepo.findById(userId)).thenReturn(Optional.of(linkedUser));
        when(studentRepo.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepo.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkActionResponse blockResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(s1Id, pendingId), StudentBulkActionRequest.Action.BLOCK, null
        ), null);
        assertThat(blockResp.updatedCount()).isEqualTo(1);
        assertThat(blockResp.skippedCount()).isEqualTo(1);
        assertThat(s1.getStatus()).isEqualTo(StudentStatus.BLOCKED);
        assertThat(linkedUser.getStatus()).isEqualTo(UserStatus.BLOCKED);

        BulkActionResponse unblockResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(s1Id), StudentBulkActionRequest.Action.UNBLOCK, null
        ), null);
        assertThat(unblockResp.updatedCount()).isEqualTo(1);
        assertThat(s1.getStatus()).isEqualTo(StudentStatus.ACTIVE);
        assertThat(linkedUser.getStatus()).isEqualTo(UserStatus.ACTIVE);
        verify(userRepo, org.mockito.Mockito.times(2)).findById(userId);
    }

    @Test
    void controllerDelegatesBulkEndpoint() {
        StudentImportService importService = mock(StudentImportService.class);
        StudentService studentService = mock(StudentService.class);
        AdminStudentController controller = new AdminStudentController(importService, studentService);
        StudentBulkActionRequest req = new StudentBulkActionRequest(
                List.of(UUID.randomUUID()), StudentBulkActionRequest.Action.BLOCK, null
        );
        BulkActionResponse expected = new BulkActionResponse(1, 0, List.of());
        when(studentService.bulkAction(req, null)).thenReturn(expected);

        ResponseEntity<BulkActionResponse> resp = controller.bulkAction(req, null);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resp.getBody()).isEqualTo(expected);
    }
}
