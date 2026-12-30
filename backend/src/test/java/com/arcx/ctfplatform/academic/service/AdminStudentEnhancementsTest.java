package com.arcx.ctfplatform.academic.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.arcx.ctfplatform.academic.controller.AdminStudentController;
import com.arcx.ctfplatform.academic.dto.AdminStudentAttemptDto;
import com.arcx.ctfplatform.academic.dto.StudentBulkActionRequest;
import com.arcx.ctfplatform.academic.dto.StudentResponse;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;

class AdminStudentEnhancementsTest {

    @SuppressWarnings("unchecked")
    private StudentService createService(
            StudentRepository studentRepo,
            AcademicGroupRepository groupRepo,
            UserRepository userRepo,
            AttemptRepository attemptRepo
    ) {
        IMapping<Student, StudentResponse> mapper = mock(IMapping.class);
        when(mapper.mapping(any(Student.class))).thenAnswer(inv -> {
            Student s = inv.getArgument(0);
            return new StudentResponse(
                    s.getId(), s.getFirstName(), s.getLastName(), s.getMiddleName(),
                    s.getFullName(), s.getStudentCode(), s.getUserId(), null, null,
                    null, null, null, null, s.getStatus(), null, null, null,
                    s.getPairNumber(), 0.0, 0.0, 0.0, 0.0, null, null
            );
        });
        StudentService service = new StudentService(studentRepo, groupRepo, userRepo, mapper);
        service.setAttemptRepository(attemptRepo);
        return service;
    }

    @Test
    void getStudentsNormalizesAndForwardsAllFilters() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        StudentService service = createService(
                studentRepo, mock(AcademicGroupRepository.class), mock(UserRepository.class), mock(AttemptRepository.class)
        );
        UUID groupId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        Pageable pageable = PageRequest.of(0, 25);
        Student s = Student.builder().id(UUID.randomUUID()).firstName("Иван").lastName("Петров").studentCode("ST1").status(StudentStatus.ACTIVE).build();

        when(studentRepo.findByFilters(null, null, null, "Петров", groupId, flowId, StudentStatus.ACTIVE, pageable))
                .thenReturn(new PageImpl<>(List.of(s), pageable, 1));

        Page<StudentResponse> page = service.getStudents("  ", "", null, "  Петров ", groupId, flowId, StudentStatus.ACTIVE, pageable);
        assertThat(page.getTotalElements()).isEqualTo(1);
        assertThat(page.getContent().get(0).studentCode()).isEqualTo("ST1");
        verify(studentRepo).findByFilters(null, null, null, "Петров", groupId, flowId, StudentStatus.ACTIVE, pageable);
    }

    @Test
    void bulkActionSupportsOutOfRatingDisqualifyAndBindings() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        StudentService service = createService(
                studentRepo, mock(AcademicGroupRepository.class), userRepo, mock(AttemptRepository.class)
        );

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID pendingApproveId = UUID.randomUUID();
        UUID pendingRejectId = UUID.randomUUID();
        UUID pendingUserId = UUID.randomUUID();

        Student s1 = Student.builder().id(s1Id).studentCode("S1").status(StudentStatus.ACTIVE).build();
        Student s2 = Student.builder().id(s2Id).studentCode("S2").status(StudentStatus.ACTIVE).build();
        Student pendingApprove = Student.builder().id(pendingApproveId).studentCode("S3").userId(pendingUserId).status(StudentStatus.PENDING_BINDING_VERIFICATION).build();
        Student pendingReject = Student.builder().id(pendingRejectId).studentCode("S4").userId(pendingUserId).status(StudentStatus.PENDING_BINDING_VERIFICATION).build();
        User applicant = User.builder().id(pendingUserId).role(Role.STUDENT).status(UserStatus.BLOCKED).build();

        when(studentRepo.findById(s1Id)).thenReturn(Optional.of(s1));
        when(studentRepo.findById(s2Id)).thenReturn(Optional.of(s2));
        when(studentRepo.findById(pendingApproveId)).thenReturn(Optional.of(pendingApprove));
        when(studentRepo.findById(pendingRejectId)).thenReturn(Optional.of(pendingReject));
        when(userRepo.findById(pendingUserId)).thenReturn(Optional.of(applicant));
        when(studentRepo.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepo.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkActionResponse outOfRatingResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(s1Id, pendingApproveId), StudentBulkActionRequest.Action.SET_OUT_OF_RATING, null
        ), null);
        assertThat(outOfRatingResp.updatedCount()).isEqualTo(1);
        assertThat(outOfRatingResp.skippedCount()).isEqualTo(1);
        assertThat(s1.getStatus()).isEqualTo(StudentStatus.OUT_OF_RATING);

        BulkActionResponse dqResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(s2Id), StudentBulkActionRequest.Action.DISQUALIFY, null
        ), null);
        assertThat(dqResp.updatedCount()).isEqualTo(1);
        assertThat(s2.getStatus()).isEqualTo(StudentStatus.DISQUALIFIED);

        BulkActionResponse approveResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(pendingApproveId, s1Id), StudentBulkActionRequest.Action.APPROVE_BINDING, null
        ), null);
        assertThat(approveResp.updatedCount()).isEqualTo(1);
        assertThat(approveResp.skippedCount()).isEqualTo(1);
        assertThat(pendingApprove.getStatus()).isEqualTo(StudentStatus.ACTIVE);
        assertThat(applicant.getStatus()).isEqualTo(UserStatus.ACTIVE);

        BulkActionResponse rejectResp = service.bulkAction(new StudentBulkActionRequest(
                List.of(pendingRejectId), StudentBulkActionRequest.Action.REJECT_BINDING, null
        ), null);
        assertThat(rejectResp.updatedCount()).isEqualTo(1);
        assertThat(pendingReject.getUserId()).isNull();
        assertThat(pendingReject.getStatus()).isEqualTo(StudentStatus.ACTIVE);
    }

    @Test
    void getStudentAttemptsDetectsBurstAndSharedWrongFlagSignals() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        AttemptRepository attemptRepo = mock(AttemptRepository.class);
        StudentService service = createService(
                studentRepo, mock(AcademicGroupRepository.class), mock(UserRepository.class), attemptRepo
        );

        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID otherTaskId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).studentCode("ST1").status(StudentStatus.ACTIVE).build();
        when(studentRepo.findById(studentId)).thenReturn(Optional.of(student));

        Instant base = Instant.parse("2026-05-01T10:00:00Z");
        UUID a1 = UUID.randomUUID();
        UUID a2 = UUID.randomUUID();
        UUID a3 = UUID.randomUUID();
        UUID a4 = UUID.randomUUID();
        UUID a5 = UUID.randomUUID();

        List<Object[]> rows = List.of(
                new Object[]{a5, otherTaskId, "Task 2", compId, "Comp", "CTF{ok}", true, 100, base.plusSeconds(60), "Recon"},
                new Object[]{a4, taskId, "Task 1", compId, "Comp", "CTF{wrong_shared}", false, 0, base.plusSeconds(20)},
                new Object[]{a3, taskId, "Task 1", compId, "Comp", "CTF{w3}", false, 0, base.plusSeconds(15)},
                new Object[]{a2, taskId, "Task 1", compId, "Comp", "CTF{w2}", false, 0, base.plusSeconds(10)},
                new Object[]{a1, taskId, "Task 1", compId, "Comp", "CTF{w1}", false, 0, base}
        );

        when(attemptRepo.findAdminAttemptsByStudentId(eq(studentId), eq(null), eq(null), any(Pageable.class)))
                .thenReturn(rows);
        when(attemptRepo.findSharedWrongFlags(eq(studentId), any(), any()))
                .thenReturn(List.<Object[]>of(new Object[]{taskId, "CTF{wrong_shared}"}));

        List<AdminStudentAttemptDto> result = service.getStudentAttempts(studentId, null, null, 999);
        assertThat(result).hasSize(5);

        // Verify limit was clamped to max 500
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(attemptRepo).findAdminAttemptsByStudentId(eq(studentId), eq(null), eq(null), pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(500);

        AdminStudentAttemptDto correctDto = result.get(0);
        assertThat(correctDto.id()).isEqualTo(a5);
        assertThat(correctDto.isCorrect()).isTrue();
        assertThat(correctDto.signals()).isEmpty();
        assertThat(correctDto.taskCategory()).isEqualTo("Recon");

        AdminStudentAttemptDto sharedAndBurstDto = result.get(1);
        assertThat(sharedAndBurstDto.id()).isEqualTo(a4);
        assertThat(sharedAndBurstDto.taskCategory()).isNull();
        assertThat(sharedAndBurstDto.signals()).containsExactlyInAnyOrder(
                "Частые попытки (4 за 30 с)",
                "Совпадение неверного флага с другим студентом"
        );

        AdminStudentAttemptDto burstOnlyDto = result.get(4);
        assertThat(burstOnlyDto.id()).isEqualTo(a1);
        assertThat(burstOnlyDto.signals()).containsExactly("Частые попытки (4 за 30 с)");
    }

    @Test
    void getStudentAttemptsThrowsWhenStudentMissing() {
        StudentRepository studentRepo = mock(StudentRepository.class);
        StudentService service = createService(
                studentRepo, mock(AcademicGroupRepository.class), mock(UserRepository.class), mock(AttemptRepository.class)
        );
        UUID missingId = UUID.randomUUID();
        when(studentRepo.findById(missingId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getStudentAttempts(missingId, null, null, 100))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Student not found");
    }

    @Test
    void controllerDelegatesGetStudentsAndAttemptsEndpoints() {
        StudentService studentService = mock(StudentService.class);
        AdminStudentController controller = new AdminStudentController(mock(StudentImportService.class), studentService);
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        Pageable pageable = PageRequest.of(0, 50);

        when(studentService.getStudents(null, null, null, "test", groupId, flowId, StudentStatus.OUT_OF_RATING, pageable))
                .thenReturn(Page.empty(pageable));
        ResponseEntity<Page<StudentResponse>> pageResp = controller.getStudents(
                null, null, null, "test", groupId, flowId, StudentStatus.OUT_OF_RATING, pageable
        );
        assertThat(pageResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        List<AdminStudentAttemptDto> expectedAttempts = List.of(
                new AdminStudentAttemptDto(UUID.randomUUID(), taskId, "Task", null, null, "flag", false, 0, Instant.now(), List.of())
        );
        when(studentService.getStudentAttempts(studentId, taskId, false, 100)).thenReturn(expectedAttempts);
        ResponseEntity<List<AdminStudentAttemptDto>> attemptsResp = controller.getStudentAttempts(studentId, taskId, false, 100);
        assertThat(attemptsResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(attemptsResp.getBody()).isEqualTo(expectedAttempts);
    }
}
