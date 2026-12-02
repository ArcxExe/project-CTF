package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.StudentResponse;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequest;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StudentServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private AcademicGroupRepository groupRepository;
    @Mock
    private IMapping<Student, StudentResponse> studentMapper;

    private StudentService studentService;

    @BeforeEach
    void setUp() {
        studentService = new StudentService(
                studentRepository,
                groupRepository,
                userRepository,
                studentMapper
        );
    }

    @Test
    @DisplayName("deleteStudent cleans up studentLabs alongside other student dependencies")
    void testDeleteStudentCleansUpStudentLabs() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).build();
        User regularStudentUser = User.builder()
                .id(userId)
                .username("student")
                .email("student@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(userRepository.findById(userId)).thenReturn(Optional.of(regularStudentUser));

        studentService.deleteStudent(studentId);

        verify(studentRepository).deleteStudentLabsByStudentId(studentId);
        verify(studentRepository).deleteLabScoresByStudentId(studentId);
        verify(studentRepository).deleteLabScoreHistoryByStudentId(studentId);
        verify(studentRepository).deleteManualSubmissionsByStudentId(studentId);
        verify(studentRepository).deleteQuizAttemptsByStudentId(studentId);
        verify(studentRepository).deleteScoreAdjustmentsByStudentId(studentId);
        verify(studentRepository).deleteHiddenStudentsByStudentIdIn(java.util.List.of(studentId));
        verify(studentRepository).delete(student);
        // Issue #66: non-demo UUID user named "student" is deleted when demoAccountsEnabled=false
        verify(userRepository).deleteById(userId);
    }

    @Test
    @DisplayName("Issue #34: deleteStudent writes audit log and broadcasts leaderboard update")
    void testDeleteStudentAuditsAndBroadcasts() {
        AuditService auditService = mock(AuditService.class);
        LeaderboardService leaderboardService = mock(LeaderboardService.class);

        StudentService fullService = new StudentService(
                studentRepository,
                groupRepository,
                userRepository,
                studentMapper,
                null,
                null,
                auditService,
                leaderboardService
        );

        UUID studentId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).studentCode("STU-DEL").build();
        User instructor = User.builder()
                .id(UUID.randomUUID())
                .username("instructor1")
                .role(Role.INSTRUCTOR)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));

        fullService.deleteStudent(studentId, instructor);

        verify(studentRepository).deleteHiddenStudentsByStudentIdIn(java.util.List.of(studentId));
        verify(auditService).logEvent(
                eq(instructor.getId()),
                eq("instructor1"),
                eq("INSTRUCTOR"),
                eq("STUDENT_DELETED"),
                eq(studentId.toString()),
                eq("STU-DEL"),
                eq("Deleted student STU-DEL"),
                isNull()
        );
        verify(leaderboardService).broadcastUpdate();
    }

    @Test
    @DisplayName("deleteStudent recalculates promo code used counts when PromoCodeRepository is injected")
    void testDeleteStudentRecalculatesPromoCodeUsedCounts() {
        com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository promoCodeRepository =
                mock(com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository.class);
        com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository promoCodeClaimRepository =
                mock(com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository.class);

        StudentService serviceWithPromo = new StudentService(
                studentRepository,
                groupRepository,
                userRepository,
                studentMapper,
                promoCodeRepository,
                promoCodeClaimRepository,
                null
        );

        UUID studentId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));

        serviceWithPromo.deleteStudent(studentId);

        verify(promoCodeClaimRepository).deleteByStudentIdIn(java.util.List.of(studentId));
        verify(promoCodeRepository).recalculateUsedCounts();
    }

    @Test
    @DisplayName("updateStatus synchronizes linked STUDENT UserStatus and forbids manual PENDING_BINDING_VERIFICATION (#66)")
    void testUpdateStatusSyncsLinkedUserStatusAndBlocksManualPendingStatus() {
        LeaderboardService leaderboardService = mock(LeaderboardService.class);
        AuditService auditService = mock(AuditService.class);
        StudentService fullService = new StudentService(
                studentRepository,
                groupRepository,
                userRepository,
                studentMapper,
                null,
                null,
                auditService,
                leaderboardService
        );

        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .studentCode("STU-100")
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        User linkedUser = User.builder()
                .id(userId)
                .username("ivanov")
                .email("ivanov@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        User admin = User.builder()
                .id(UUID.randomUUID())
                .username("admin1")
                .role(Role.ADMIN)
                .build();

        assertThrows(
                IllegalArgumentException.class,
                () -> fullService.updateStatus(studentId, StudentStatus.PENDING_BINDING_VERIFICATION, admin)
        );

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentRepository.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRepository.findById(userId)).thenReturn(Optional.of(linkedUser));

        fullService.updateStatus(studentId, StudentStatus.BLOCKED, admin);

        assertEquals(StudentStatus.BLOCKED, student.getStatus());
        assertEquals(UserStatus.BLOCKED, linkedUser.getStatus());
        verify(userRepository).save(linkedUser);

        fullService.updateStatus(studentId, StudentStatus.ACTIVE, admin);

        assertEquals(StudentStatus.ACTIVE, student.getStatus());
        assertEquals(UserStatus.ACTIVE, linkedUser.getStatus());
        verify(userRepository, times(2)).save(linkedUser);
        verify(leaderboardService, times(2)).broadcastUpdate();
    }

    @Test
    @DisplayName("Issue #52: approveBinding and rejectBinding on StudentBindingRequest preserve student status and clean up competing requests")
    void testBindingRequestApproveAndRejectPreserveStudentStatus() {
        StudentBindingRequestRepository bindingRepo = mock(StudentBindingRequestRepository.class);
        LeaderboardService leaderboardService = mock(LeaderboardService.class);
        StudentService service = new StudentService(
                studentRepository,
                groupRepository,
                userRepository,
                studentMapper,
                null,
                null,
                null,
                leaderboardService,
                bindingRepo,
                false
        );

        UUID studentId = UUID.randomUUID();
        UUID ownerUserId = UUID.randomUUID();
        UUID trollUserId = UUID.randomUUID();
        UUID ownerReqId = UUID.randomUUID();
        UUID trollReqId = UUID.randomUUID();

        Student outOfRatingStudent = Student.builder()
                .id(studentId)
                .studentCode("STU-OOR")
                .status(StudentStatus.OUT_OF_RATING)
                .build();
        User ownerUser = User.builder()
                .id(ownerUserId)
                .username("real_owner")
                .email("owner@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        User trollUser = User.builder()
                .id(trollUserId)
                .username("troll_user")
                .email("troll@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        StudentBindingRequest ownerReq = StudentBindingRequest.builder()
                .id(ownerReqId)
                .studentId(studentId)
                .userId(ownerUserId)
                .status(StudentBindingRequestStatus.PENDING)
                .build();
        StudentBindingRequest trollReq = StudentBindingRequest.builder()
                .id(trollReqId)
                .studentId(studentId)
                .userId(trollUserId)
                .status(StudentBindingRequestStatus.PENDING)
                .build();

        when(bindingRepo.findById(ownerReqId)).thenReturn(Optional.of(ownerReq));
        when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(outOfRatingStudent));
        when(userRepository.findById(ownerUserId)).thenReturn(Optional.of(ownerUser));
        when(bindingRepo.findAllByStudentIdAndStatus(studentId, StudentBindingRequestStatus.PENDING))
                .thenReturn(List.of(ownerReq, trollReq));
        when(studentRepository.findByUserId(trollUserId)).thenReturn(Optional.empty());
        when(userRepository.findById(trollUserId)).thenReturn(Optional.of(trollUser));

        service.approveBinding(ownerReqId, null);

        assertEquals(ownerUserId, outOfRatingStudent.getUserId());
        assertEquals(StudentStatus.OUT_OF_RATING, outOfRatingStudent.getStatus());
        verify(bindingRepo).delete(ownerReq);
        verify(bindingRepo).delete(trollReq);
        verify(userRepository).deleteById(trollUserId);
        verify(leaderboardService).broadcastUpdate();

        // Rejecting a request for a DISQUALIFIED student leaves DISQUALIFIED untouched
        UUID disqStudentId = UUID.randomUUID();
        UUID disqApplicantId = UUID.randomUUID();
        UUID disqReqId = UUID.randomUUID();
        Student disqStudent = Student.builder()
                .id(disqStudentId)
                .studentCode("STU-DISQ")
                .status(StudentStatus.DISQUALIFIED)
                .build();
        User disqApplicant = User.builder()
                .id(disqApplicantId)
                .username("applicant2")
                .email("app2@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        StudentBindingRequest disqReq = StudentBindingRequest.builder()
                .id(disqReqId)
                .studentId(disqStudentId)
                .userId(disqApplicantId)
                .status(StudentBindingRequestStatus.PENDING)
                .build();

        when(bindingRepo.findById(disqReqId)).thenReturn(Optional.of(disqReq));
        when(studentRepository.findById(disqStudentId)).thenReturn(Optional.of(disqStudent));
        when(studentRepository.findByUserId(disqApplicantId)).thenReturn(Optional.empty());
        when(userRepository.findById(disqApplicantId)).thenReturn(Optional.of(disqApplicant));

        service.rejectBinding(disqReqId, null);

        assertEquals(StudentStatus.DISQUALIFIED, disqStudent.getStatus());
        assertNull(disqStudent.getUserId());
        verify(bindingRepo).delete(disqReq);
        verify(userRepository).deleteById(disqApplicantId);
    }

    @Test
    @DisplayName("rejectBinding deletes regular STUDENT user in legacy fallback")
    void testRejectBindingDeletesStudentUser() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .studentCode("STU-101")
                .userId(userId)
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        User studentUser = User.builder()
                .id(userId)
                .username("newstudent")
                .email("newstudent@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(userRepository.findById(userId)).thenReturn(Optional.of(studentUser));

        studentService.rejectBinding(studentId, null);

        assertNull(student.getUserId());
        assertEquals(StudentStatus.ACTIVE, student.getStatus());
        verify(userRepository).deleteById(userId);
    }

    @Test
    @DisplayName("rejectBinding never deletes ADMIN, INSTRUCTOR, or demo student accounts")
    void testRejectBindingPreservesProtectedAccounts() {
        UUID studentId = UUID.randomUUID();
        UUID adminUserId = UUID.randomUUID();
        Student studentWithAdmin = Student.builder()
                .id(studentId)
                .studentCode("STU-102")
                .userId(adminUserId)
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        User adminUser = User.builder()
                .id(adminUserId)
                .username("admin")
                .email("admin@ctf.local")
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(studentWithAdmin));
        when(userRepository.findById(adminUserId)).thenReturn(Optional.of(adminUser));

        studentService.rejectBinding(studentId, null);

        assertNull(studentWithAdmin.getUserId());
        assertEquals(StudentStatus.ACTIVE, studentWithAdmin.getStatus());
        verify(userRepository, never()).deleteById(adminUserId);

        UUID demoUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        Student studentWithDemo = Student.builder()
                .id(studentId)
                .studentCode("STU-0001")
                .userId(demoUserId)
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(studentWithDemo));

        studentService.rejectBinding(studentId, null);

        verify(userRepository, never()).deleteById(demoUserId);
    }

    @Test
    @DisplayName("Issue #30: createStudent and updateStudent reject case-insensitive duplicate studentCode")
    void testCaseInsensitiveStudentCodeUniqueness() {
        Student existing = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("STU-01")
                .build();

        when(studentRepository.findByStudentCode("stu-01")).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCodeIgnoreCase("stu-01")).thenReturn(Optional.of(existing));

        com.arcx.ctfplatform.academic.dto.StudentCreateRequest createReq =
                new com.arcx.ctfplatform.academic.dto.StudentCreateRequest("Иван", "Иванов", null, " stu-01 ", null, null);
        assertThrows(
                IllegalArgumentException.class,
                () -> studentService.createStudent(createReq, null)
        );
        verify(studentRepository, never()).save(any());

        UUID otherId = UUID.randomUUID();
        Student other = Student.builder().id(otherId).studentCode("STU-02").build();
        when(studentRepository.findById(otherId)).thenReturn(Optional.of(other));
        com.arcx.ctfplatform.academic.dto.StudentUpdateRequest updateReq =
                new com.arcx.ctfplatform.academic.dto.StudentUpdateRequest("Петр", "Петров", null, "stu-01", null, null);
        assertThrows(
                IllegalArgumentException.class,
                () -> studentService.updateStudent(otherId, updateReq, null)
        );
        verify(studentRepository, never()).save(any());
    }
}
