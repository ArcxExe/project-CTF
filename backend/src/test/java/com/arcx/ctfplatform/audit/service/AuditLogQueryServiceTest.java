package com.arcx.ctfplatform.audit.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.controller.AuditLogController.AuditLogDto;
import com.arcx.ctfplatform.audit.entity.AuditLog;
import com.arcx.ctfplatform.audit.repository.AuditLogRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuditLogQueryServiceTest {

    @Mock
    private AuditLogRepository auditLogRepository;

    @Mock
    private StudentRepository studentRepository;

    @Mock
    private UserRepository userRepository;

    @Test
    @DisplayName("search caps page size at MAX_PAGE_SIZE, clamps page >= 0, and sorts by timestamp DESC")
    void searchUsesBoundedPageableAndTimestampDesc() {
        AuditLogQueryService service = new AuditLogQueryService(auditLogRepository, studentRepository, userRepository);

        when(auditLogRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        service.search(-3, 5000, null, null, null, null, null);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(auditLogRepository).findAll(any(Specification.class), pageableCaptor.capture());

        Pageable used = pageableCaptor.getValue();
        assertThat(used.getPageNumber()).isZero();
        assertThat(used.getPageSize()).isEqualTo(AuditLogQueryService.MAX_PAGE_SIZE);
        Sort.Order order = used.getSort().getOrderFor("timestamp");
        assertThat(order).isNotNull();
        assertThat(order.getDirection()).isEqualTo(Sort.Direction.DESC);
    }

    @Test
    @DisplayName("search returns empty page immediately when from > to")
    void searchReturnsEmptyWhenRangeIsInverted() {
        AuditLogQueryService service = new AuditLogQueryService(auditLogRepository, studentRepository, userRepository);

        Page<AuditLogDto> result = service.search(
                0,
                25,
                null,
                null,
                null,
                Instant.parse("2026-12-26T00:00:00Z"),
                Instant.parse("2026-12-20T00:00:00Z")
        );

        assertThat(result).isEmpty();
        verify(auditLogRepository, never()).findAll(any(Specification.class), any(Pageable.class));
    }

    @Test
    @DisplayName("search looks up matching students by query text")
    void searchQueriesStudentsForFullNameLookup() {
        AuditLogQueryService service = new AuditLogQueryService(auditLogRepository, studentRepository, userRepository);
        UUID uid = UUID.randomUUID();
        UUID sid = UUID.randomUUID();
        Student student = Student.builder()
                .id(sid)
                .userId(uid)
                .lastName("Пашутин")
                .firstName("Никита")
                .studentCode("nikpsh")
                .build();

        when(studentRepository.findMatchingForAuditSearch("%пашут%")).thenReturn(List.of(student));
        when(auditLogRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        service.search(0, 50, "Пашут", "STUDENT", null, null, null);

        verify(studentRepository).findMatchingForAuditSearch("%пашут%");
        verify(auditLogRepository).findAll(any(Specification.class), any(Pageable.class));
    }

    @Test
    @DisplayName("enrich resolves actor FIO by userId, fallback by studentCode, and targetLabel for STUDENT/LAB/USER targets")
    void enrichResolvesActorsAndTargets() {
        AuditLogQueryService service = new AuditLogQueryService(auditLogRepository, studentRepository, userRepository);

        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("ЗИАИТ-104").build();

        UUID student1Id = UUID.randomUUID();
        UUID student1UserId = UUID.randomUUID();
        Student student1 = Student.builder()
                .id(student1Id)
                .userId(student1UserId)
                .lastName("Пашутин")
                .firstName("Никита")
                .middleName("Сергеевич")
                .studentCode("nikpsh")
                .academicGroup(group)
                .build();

        UUID student2Id = UUID.randomUUID();
        Student student2 = Student.builder()
                .id(student2Id)
                .lastName("Кузнецова")
                .firstName("Алина")
                .studentCode("ЗИАИТ104-29-F70A16")
                .academicGroup(group)
                .build();

        UUID adminUserId = UUID.randomUUID();
        User adminUser = User.builder()
                .id(adminUserId)
                .username("instructor")
                .build();

        AuditLog loginLog = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-25T17:43:47Z"))
                .userId(student1UserId)
                .username("nikpsh")
                .role("STUDENT")
                .actionType("USER_LOGIN")
                .targetObject("USER:" + student1UserId)
                .newValue("SUCCESS")
                .build();

        AuditLog slotsSpinLog = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-25T10:06:25Z"))
                .userId(null)
                .username("ЗИАИТ104-29-F70A16")
                .role("PARTICIPANT")
                .actionType("SLOTS_SPIN")
                .targetObject("SLOTS:" + UUID.randomUUID())
                .newValue("revision=13, stake=100, net=100")
                .build();

        AuditLog labLog = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-25T10:07:51Z"))
                .userId(adminUserId)
                .username("instructor")
                .role("ADMIN")
                .actionType("LAB_CREDIT_UPDATE")
                .targetObject("STUDENT:" + student1Id + ":LAB:3")
                .oldValue("false")
                .newValue("true")
                .build();

        AuditLog adminTargetLog = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-25T10:07:04Z"))
                .userId(adminUserId)
                .username("instructor")
                .role("ADMIN")
                .actionType("USER_LOGIN")
                .targetObject("USER:" + adminUserId)
                .newValue("SUCCESS")
                .build();

        AuditLog gradebookLog = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-25T10:08:00Z"))
                .userId(adminUserId)
                .username("instructor")
                .role("ADMIN")
                .actionType("GRADEBOOK_UPDATE")
                .targetObject("STUDENT:" + student2Id)
                .oldValue("kt=[0]")
                .newValue("kt=[99]")
                .build();

        when(studentRepository.findAllWithAcademicGroupByUserIdIn(anyCollection()))
                .thenReturn(List.of(student1));
        when(studentRepository.findAllWithAcademicGroupByIdIn(anyCollection()))
                .thenReturn(List.of(student1, student2));
        when(studentRepository.findAllWithAcademicGroupByStudentCodeLowerIn(anyCollection()))
                .thenReturn(List.of(student2));
        when(userRepository.findAllById(anyCollection()))
                .thenReturn(List.of(adminUser));

        List<AuditLogDto> result = service.enrich(List.of(
                loginLog, slotsSpinLog, labLog, adminTargetLog, gradebookLog
        ));

        assertThat(result).hasSize(5);

        assertThat(result.get(0).actorFullName()).isEqualTo("Пашутин Никита Сергеевич");
        assertThat(result.get(0).actorGroupName()).isEqualTo("ЗИАИТ-104");
        assertThat(result.get(0).targetLabel()).isEqualTo("Пашутин Никита Сергеевич");

        assertThat(result.get(1).actorFullName()).isEqualTo("Кузнецова Алина");
        assertThat(result.get(1).actorGroupName()).isEqualTo("ЗИАИТ-104");
        assertThat(result.get(1).targetLabel()).isNull();

        assertThat(result.get(2).actorFullName()).isNull();
        assertThat(result.get(2).targetLabel()).isEqualTo("Пашутин Никита Сергеевич (ЛР №3)");

        assertThat(result.get(3).actorFullName()).isNull();
        assertThat(result.get(3).targetLabel()).isEqualTo("instructor");

        assertThat(result.get(4).targetLabel()).isEqualTo("Кузнецова Алина");
    }
}
