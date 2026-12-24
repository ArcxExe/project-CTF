package com.arcx.ctfplatform.students.service.lab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.students.dto.lab.AdminStudentLabSummaryDto;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;

class StudentLabManagementServiceTest {

    private StudentRepository studentRepository;
    private StudentLabRepository studentLabRepository;
    private LabScoreRepository labScoreRepository;
    private StudentLabHistoryRepository studentLabHistoryRepository;
    private LabScoreService labScoreService;
    private AuditService auditService;
    private StudentLabManagementService service;

    private Student student;
    private AcademicGroup group;

    @BeforeEach
    void setUp() {
        studentRepository = mock(StudentRepository.class);
        studentLabRepository = mock(StudentLabRepository.class);
        labScoreRepository = mock(LabScoreRepository.class);
        studentLabHistoryRepository = mock(StudentLabHistoryRepository.class);
        labScoreService = mock(LabScoreService.class);
        auditService = mock(AuditService.class);

        service = new StudentLabManagementService(
                studentRepository,
                studentLabRepository,
                labScoreRepository,
                studentLabHistoryRepository,
                labScoreService
        );
        service.setAuditService(auditService);

        group = AcademicGroup.builder().id(UUID.randomUUID()).name("ИУ7-51Б").build();
        student = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Иванов")
                .firstName("Иван")
                .studentCode("STU-001")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        when(labScoreService.resolveCurrentActor()).thenReturn(new LabScoreService.ActorInfo(UUID.randomUUID(), "prof_ivanov"));
    }

    @Test
    @DisplayName("getStudentLabsOverviewForStudent hides actorUserId and anonymizes admin/game actor names")
    void studentOverviewAnonymizesActors() {
        UUID adminId = UUID.randomUUID();
        StudentLabHistory adminEntry = StudentLabHistory.builder()
                .id(UUID.randomUUID()).student(student).labNumber(1)
                .source(LabHistorySource.ADMIN_CREDIT)
                .oldScore(BigDecimal.valueOf(10)).newScore(BigDecimal.valueOf(10)).delta(BigDecimal.ZERO)
                .oldAccepted(false).newAccepted(true)
                .reason("Зачтено вручную").actorUserId(adminId).actorName("prof_secret_login")
                .createdAt(Instant.now()).build();
        StudentLabHistory gameEntry = StudentLabHistory.builder()
                .id(UUID.randomUUID()).student(student).labNumber(1)
                .source(LabHistorySource.BLACKJACK)
                .oldScore(BigDecimal.valueOf(5)).newScore(BigDecimal.valueOf(10)).delta(BigDecimal.valueOf(5))
                .oldAccepted(false).newAccepted(false)
                .reason("Блэкджек «Додеп»").actorUserId(null).actorName("Система")
                .createdAt(Instant.now()).build();

        when(studentRepository.findByIdWithAcademicGroup(student.getId())).thenReturn(Optional.of(student));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.empty());
        when(studentLabHistoryRepository.findAllByStudentIdOrderByCreatedAtDesc(student.getId()))
                .thenReturn(List.of(adminEntry, gameEntry));

        StudentLabsOverviewDto studentDto = service.getStudentLabsOverviewForStudent(student.getId());
        var lab1History = studentDto.labs().get(0).history();
        assertThat(lab1History).hasSize(2);
        assertThat(lab1History.get(0).actorUserId()).isNull();
        assertThat(lab1History.get(0).actorName()).isEqualTo("Преподаватель");
        assertThat(lab1History.get(1).actorUserId()).isNull();
        assertThat(lab1History.get(1).actorName()).isEqualTo("Система");

        StudentLabsOverviewDto adminDto = service.getStudentLabsOverviewForAdmin(student.getId());
        var adminLab1History = adminDto.labs().get(0).history();
        assertThat(adminLab1History.get(0).actorUserId()).isEqualTo(adminId);
        assertThat(adminLab1History.get(0).actorName()).isEqualTo("prof_secret_login");
    }

    @Test
    @DisplayName("getAdminStudentsSummary sorts alphabetically with ru-RU Collator and counts pendingConfirmationCount")
    void adminStudentsSummarySortsAlphabeticallyAndCountsPending() {
        Student yakovlev = Student.builder().id(UUID.randomUUID()).lastName("Яковлев").firstName("Иван").studentCode("S1").status(StudentStatus.ACTIVE).build();
        Student elkin = Student.builder().id(UUID.randomUUID()).lastName("Ёлкин").firstName("Сергей").studentCode("S2").status(StudentStatus.ACTIVE).build();
        Student egorov = Student.builder().id(UUID.randomUUID()).lastName("Егоров").firstName("Андрей").studentCode("S3").status(StudentStatus.ACTIVE).build();
        Student abramov = Student.builder().id(UUID.randomUUID()).lastName("Абрамов").firstName("Дмитрий").studentCode("S4").status(StudentStatus.ACTIVE).build();

        StudentLab pendingLab = StudentLab.builder().student(abramov).labNumber(1).score(10.0).isAccepted(false).build();
        StudentLab acceptedLab = StudentLab.builder().student(abramov).labNumber(2).score(12.0).isAccepted(true).build();

        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(yakovlev, elkin, egorov, abramov));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of(pendingLab, acceptedLab));
        when(labScoreRepository.findAllByStudentIdIn(any())).thenReturn(List.of());

        List<AdminStudentLabSummaryDto> list = service.getAdminStudentsSummary(null);
        assertThat(list).extracting(AdminStudentLabSummaryDto::fullName).containsExactly(
                "Абрамов Дмитрий",
                "Егоров Андрей",
                "Ёлкин Сергей",
                "Яковлев Иван"
        );
        AdminStudentLabSummaryDto first = list.get(0);
        assertThat(first.acceptedLabsCount()).isEqualTo(1);
        assertThat(first.pendingConfirmationCount()).isEqualTo(1);
        assertThat(first.notStartedCount()).isEqualTo(6);
    }

    @Test
    @DisplayName("updateLabCredit resets manualEligibilityOverride=false, preserves manualScoreOverride=true, audits, and broadcasts")
    void updateLabCreditResetsEligibilityOverrideAndPreservesScoreOverride() {
        List<StudentLab> labs = new java.util.ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            labs.add(StudentLab.builder().student(student).labNumber(i).score(10.0).isAccepted(true).build());
        }
        StudentLab lab8 = StudentLab.builder()
                .student(student).labNumber(8).score(22.0).rawScore(18.0).defenseScore(4.0).penaltyCoefficient(1.0).isAccepted(false).build();
        labs.add(lab8);

        LabScore ls = LabScore.builder()
                .student(student).score(100).isEligible(false)
                .manualEligibilityOverride(true).manualScoreOverride(true).build();

        when(studentRepository.findByIdWithAcademicGroup(student.getId())).thenReturn(Optional.of(student));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 8)).thenReturn(Optional.of(lab8));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(labs);
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.of(ls));
        when(studentLabHistoryRepository.findAllByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of());

        StudentLabsOverviewDto res = service.updateLabCredit(student.getId(), 8, true, "Принято");

        assertThat(lab8.isAccepted()).isTrue();
        assertThat(lab8.getScore()).isEqualTo(22.0);
        assertThat(lab8.getRawScore()).isEqualTo(18.0);
        assertThat(lab8.getDefenseScore()).isEqualTo(4.0);
        assertThat(ls.isManualEligibilityOverride()).isFalse();
        assertThat(ls.isManualScoreOverride()).isTrue();
        assertThat(ls.getScore()).isEqualTo(100);
        assertThat(ls.isEligible()).isTrue();
        assertThat(res.isEligible()).isTrue();

        verify(labScoreService).recordLabHistory(
                eq(student), eq(8), eq(LabHistorySource.ADMIN_CREDIT),
                eq(22.0), eq(22.0), eq(0.0), eq(false), eq(true),
                eq("Принято"), any(), eq("prof_ivanov")
        );
        verify(auditService).logEvent(any(), any(), any(), eq("LAB_CREDIT_UPDATE"), any(), any(), any(), any());
        verify(labScoreService).broadcastAfterBulkUpdate();
    }

    @Test
    @DisplayName("acceptAllScoredLabs accepts only score>0 && !accepted labs, resets eligibility override, preserves manualScoreOverride")
    void acceptAllScoredLabsUsesSharedHelper() {
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(10.0).isAccepted(true).build();
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(8.0).isAccepted(false).build();
        StudentLab lab3 = StudentLab.builder().student(student).labNumber(3).score(12.0).isAccepted(false).build();
        StudentLab lab4 = StudentLab.builder().student(student).labNumber(4).score(0.0).isAccepted(false).build();
        List<StudentLab> labs = List.of(lab1, lab2, lab3, lab4);

        LabScore ls = LabScore.builder()
                .student(student).score(50).isEligible(true)
                .manualEligibilityOverride(true).manualScoreOverride(true).build();

        when(studentRepository.findByIdWithAcademicGroup(student.getId())).thenReturn(Optional.of(student));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(labs);
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.of(ls));
        when(studentLabHistoryRepository.findAllByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of());

        StudentLabsOverviewDto res = service.acceptAllScoredLabs(student.getId(), "Массовый зачёт");

        assertThat(lab1.isAccepted()).isTrue();
        assertThat(lab2.isAccepted()).isTrue();
        assertThat(lab3.isAccepted()).isTrue();
        assertThat(lab4.isAccepted()).isFalse();
        assertThat(ls.isManualEligibilityOverride()).isFalse();
        assertThat(ls.isManualScoreOverride()).isTrue();
        assertThat(ls.getScore()).isEqualTo(50);
        assertThat(ls.isEligible()).isFalse(); // only 3/8 accepted
        assertThat(res.isEligible()).isFalse();

        verify(labScoreService, times(2)).recordLabHistory(
                eq(student), any(Integer.class), eq(LabHistorySource.ADMIN_CREDIT),
                any(), any(), eq(0.0), eq(false), eq(true),
                eq("Массовый зачёт"), any(), eq("prof_ivanov")
        );
        verify(auditService).logEvent(any(), any(), any(), eq("LAB_ACCEPT_ALL_SCORED"), any(), any(), any(), any());
        verify(labScoreService, times(1)).broadcastAfterBulkUpdate();
    }
}
