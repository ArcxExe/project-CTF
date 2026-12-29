package com.arcx.ctfplatform.students.service.lab;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LabScoreServiceTest {

    @Mock
    private LabScoreRepository labScoreRepository;

    @Mock
    private LabScoreHistoryRepository labScoreHistoryRepository;

    @Mock
    private StudentLabRepository studentLabRepository;

    @Mock
    private StudentRepository studentRepository;

    private LabScoreService labScoreService;

    private final UUID studentId = UUID.randomUUID();
    private Student student;

    @BeforeEach
    void setUp() {
        labScoreService = new LabScoreService(
                labScoreRepository,
                labScoreHistoryRepository,
                studentLabRepository,
                studentRepository
        );
        student = Student.builder().id(studentId).studentCode("STU-100").build();
    }

    @Test
    @DisplayName("isEligible returns true when all 8 labs are accepted")
    void testAllEightLabsAcceptedIsEligible() {
        List<StudentLab> labs = new ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            labs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .isAccepted(true)
                    .score(13.75)
                    .build());
        }
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);

        boolean eligible = labScoreService.isEligible(studentId);
        assertThat(eligible).isTrue();
    }

    @Test
    @DisplayName("Acceptance Criterion 4: isEligible returns false when only 7 of 8 labs are accepted")
    void testSevenOfEightLabsIsEligibleFalse() {
        List<StudentLab> labs = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            labs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .isAccepted(true)
                    .score(13.75)
                    .build());
        }
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);

        boolean eligible = labScoreService.isEligible(studentId);
        assertThat(eligible).isFalse();
    }

    @Test
    @DisplayName("isEligible returns false when 8th lab is not accepted due to rawScore < 40%")
    void testEighthLabNotAcceptedDueToLowRawScore() {
        List<StudentLab> labs = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            labs.add(StudentLab.builder().student(student).labNumber(i).isAccepted(true).build());
        }
        labs.add(StudentLab.builder()
                .student(student)
                .labNumber(8)
                .rawScore(5.0) // 5.0 / 18.0 < 40%
                .maxRawScore(18.0)
                .defenseScore(2.0) // 2.0 / 4.0 = 50%
                .maxDefenseScore(4.0)
                .isAccepted(false)
                .build());

        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);

        assertThat(labScoreService.isEligible(studentId)).isFalse();
    }

    @Test
    @DisplayName("isEligible returns false when 8th lab is not accepted due to defenseScore < 50%")
    void testEighthLabNotAcceptedDueToLowDefenseScore() {
        List<StudentLab> labs = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            labs.add(StudentLab.builder().student(student).labNumber(i).isAccepted(true).build());
        }
        labs.add(StudentLab.builder()
                .student(student)
                .labNumber(8)
                .rawScore(10.0) // 10.0 / 18.0 >= 40%
                .maxRawScore(18.0)
                .defenseScore(1.0) // 1.0 / 4.0 = 25% < 50%
                .maxDefenseScore(4.0)
                .isAccepted(false)
                .build());

        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);

        assertThat(labScoreService.isEligible(studentId)).isFalse();
    }

    @Test
    @DisplayName("getFinalLabScore calculates total score from StudentLab list with 2 decimal precision")
    void testGetFinalLabScoreFromStudentLabs() {
        List<StudentLab> labs = new ArrayList<>();
        // Lab 1 with score 17.875
        labs.add(StudentLab.builder().student(student).labNumber(1).score(17.875).build());
        // Lab 2 with score 15.6625
        labs.add(StudentLab.builder().student(student).labNumber(2).score(15.6625).build());

        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);

        double total = labScoreService.getFinalLabScore(studentId);
        // 17.875 + 15.6625 = 33.5375 -> rounded to 33.54
        assertThat(total).isEqualTo(33.54);
        assertThat(labScoreService.getLabScore(studentId)).isEqualTo((int) Math.round(33.54));
    }

    @Test
    @DisplayName("getFinalLabScore and isEligible fallback to LabScore entity when no StudentLab exists")
    void testFallbackToLabScore() {
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(Collections.emptyList());
        LabScore score = LabScore.builder().student(student).score(110).isEligible(true).build();
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(score));

        assertThat(labScoreService.getFinalLabScore(studentId)).isEqualTo(110.0);
        assertThat(labScoreService.isEligible(studentId)).isTrue();
    }

    @Test
    @DisplayName("Regulation 1.1: Lab specs catalog contains exact values for all 8 labs totalling 143.0 points")
    void testLabSpecsCatalog() {
        assertThat(LabScoreService.LAB_SPECS).hasSize(8);
        assertThat(LabScoreService.getLabSpec(1)).isEqualTo(new LabScoreService.LabSpec(1, 8.0, 2.0));
        assertThat(LabScoreService.getLabSpec(2)).isEqualTo(new LabScoreService.LabSpec(2, 10.0, 2.0));
        assertThat(LabScoreService.getLabSpec(3)).isEqualTo(new LabScoreService.LabSpec(3, 10.0, 2.0));
        assertThat(LabScoreService.getLabSpec(4)).isEqualTo(new LabScoreService.LabSpec(4, 12.0, 3.0));
        assertThat(LabScoreService.getLabSpec(5)).isEqualTo(new LabScoreService.LabSpec(5, 20.0, 4.0));
        assertThat(LabScoreService.getLabSpec(6)).isEqualTo(new LabScoreService.LabSpec(6, 24.0, 4.0));
        assertThat(LabScoreService.getLabSpec(7)).isEqualTo(new LabScoreService.LabSpec(7, 16.0, 4.0));
        assertThat(LabScoreService.getLabSpec(8)).isEqualTo(new LabScoreService.LabSpec(8, 18.0, 4.0));

        double totalRaw = LabScoreService.LAB_SPECS.values().stream().mapToDouble(LabScoreService.LabSpec::maxRawScore).sum();
        double totalDefense = LabScoreService.LAB_SPECS.values().stream().mapToDouble(LabScoreService.LabSpec::maxDefenseScore).sum();
        assertThat(totalRaw).isEqualTo(118.0);
        assertThat(totalDefense).isEqualTo(25.0);
        assertThat(totalRaw + totalDefense).isEqualTo(143.0);
    }

    @Test
    @DisplayName("Regulation 1.2: Late penalty applies to totalRaw (raw + defense)")
    void testRecordLabAcceptanceAndPenaltyOnTotalRaw() {
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findByStudentIdAndLabNumber(studentId, 1)).thenReturn(Optional.empty());

        // Lab 1: maxRaw = 8.0, maxDefense = 2.0 (maxTotal = 10.0)
        // raw = 8.0 (>= 40%), defense = 2.0 (>= 50%), penalty = 0.85
        // totalRaw = 10.0 -> score = 10.0 * 0.85 = 8.50
        labScoreService.recordLab(studentId, 1, 8.0, 2.0, 0.85);

        verify(studentLabRepository).save(argThat(lab -> {
            return lab.isAccepted() && Math.abs(lab.getScore() - 8.50) < 0.001;
        }));
    }

    @Test
    @DisplayName("Regulation 4.8 / Test Case 5: 60% cap when defense not passed: Lab 1 raw=8, defense=0.5 -> score=6.0, accepted=false")
    void testDefenseFailed60PercentCap() {
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findByStudentIdAndLabNumber(studentId, 1)).thenReturn(Optional.empty());

        // Lab 1: maxRaw = 8.0, maxDefense = 2.0 (maxTotal = 10.0)
        // raw = 8.0 (>= 40%), defense = 0.5 (< 50% of 2.0 = 1.0)
        // totalRaw = 8.5. Defense failed -> score capped at 60% of 10.0 = 6.00 instead of 8.50
        // accepted = false
        labScoreService.recordLab(studentId, 1, 8.0, 0.5, 1.0);

        verify(studentLabRepository).save(argThat(lab -> {
            return !lab.isAccepted() && Math.abs(lab.getScore() - 6.00) < 0.001;
        }));
    }

    @Test
    @DisplayName("StudentLab.isAccepted respects explicit false override even when raw and defense scores are high")
    void testExplicitFalseOverrideOnStudentLabIsRespected() {
        StudentLab overriddenFalse = StudentLab.builder()
                .student(student)
                .labNumber(1)
                .rawScore(8.0)
                .maxRawScore(8.0)
                .defenseScore(2.0)
                .maxDefenseScore(2.0)
                .isAccepted(false)
                .build();

        assertThat(overriddenFalse.isAccepted()).isFalse();
    }

    @Test
    @DisplayName("BUG-003 & BUG-005: Summary setScore does not grant 8/8 eligibility or overwrite individual StudentLab grades")
    void testSummarySetScoreDoesNotGrantEligibilityOrOverwriteIndividualLabs() {
        StudentLab lab1 = StudentLab.builder()
                .student(student)
                .labNumber(1)
                .rawScore(8.0)
                .maxRawScore(8.0)
                .defenseScore(2.0)
                .maxDefenseScore(2.0)
                .score(10.0)
                .isAccepted(true)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab1));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.empty());

        labScoreService.setScore(studentId, 20, "Summary entry", UUID.randomUUID());

        // Individual lab 1 must NOT be overwritten
        verify(studentLabRepository, never()).save(any());
        assertThat(lab1.getScore()).isEqualTo(10.0);
        assertThat(lab1.getRawScore()).isEqualTo(8.0);
        assertThat(lab1.getDefenseScore()).isEqualTo(2.0);
        assertThat(lab1.isAccepted()).isTrue();

        // LabScore must be saved with score=20 and isEligible=false (since only 1/8 labs accepted)
        verify(labScoreRepository).save(argThat(ls -> ls.getScore() == 20 && !ls.isEligible()));
    }

    @Test
    @DisplayName("Issue #34: Manual isEligible override is respected even with partial or full StudentLab records")
    void manualEligibilityOverrideIsRespected() {
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(10.0).isAccepted(true).build();
        LabScore manualTrue = LabScore.builder()
                .student(student)
                .score(10)
                .isEligible(true)
                .manualEligibilityOverride(true)
                .build();

        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab1));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(manualTrue));
        assertThat(labScoreService.isEligible(studentId)).isTrue();

        List<StudentLab> all8 = new ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            all8.add(StudentLab.builder().student(student).labNumber(i).score(10.0).isAccepted(true).build());
        }
        LabScore manualFalse = LabScore.builder()
                .student(student)
                .score(80)
                .isEligible(false)
                .manualEligibilityOverride(true)
                .build();
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(all8);
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(manualFalse));
        assertThat(labScoreService.isEligible(studentId)).isFalse();
    }

    @Test
    @DisplayName("Issue #34: setScore without explicit isEligible preserves existing manual isEligible and overrides rounded sum")
    void setScorePreservesManualEligibilityAndOverridesRoundedSum() {
        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(100.4).isAccepted(true).build();
        LabScore existing = LabScore.builder()
                .student(student)
                .score(100)
                .isEligible(true)
                .manualEligibilityOverride(true)
                .manualScoreOverride(true)
                .build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(existing));

        labScoreService.setScore(studentId, 100, "Manual override", UUID.randomUUID());

        verify(labScoreRepository).save(argThat(ls ->
                ls.getScore() == 100 && ls.isEligible() && ls.isManualEligibilityOverride() && ls.isManualScoreOverride()));

        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab1));
        assertThat(labScoreService.getFinalLabScore(studentId)).isEqualTo(100.0);
    }

    @Test
    @DisplayName("Issue #34: recordLab rejects labNumber outside 1..8")
    void recordLabRejectsInvalidLabNumber() {
        assertThatThrownBy(() -> labScoreService.recordLab(studentId, 0, 5.0, 8.0, 1.0, 2.0, 1.0))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Invalid lab number");
        assertThatThrownBy(() -> labScoreService.recordLab(studentId, 9, 5.0, true))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Invalid lab number");
    }

    @Test
    @DisplayName("Issue #34: importLabScores skips text header, reports line 1 fractional/negative/unknown rows, and updates valid ones")
    void importLabScoresReturnsDetailedReport() {
        String csv = "studentCode,score\n"
                + "STU-100,12.5\n"
                + "STU-100,-5\n"
                + "UNKNOWN-1,50\n"
                + "STU-100,75\n";

        when(studentRepository.findByStudentCode("STU-100")).thenReturn(Optional.of(student));
        when(studentRepository.findByStudentCode("UNKNOWN-1")).thenReturn(Optional.empty());
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.empty());

        LabScoreService.LabScoreImportReport report = labScoreService.importLabScores(
                new ByteArrayInputStream(csv.getBytes(StandardCharsets.UTF_8)), UUID.randomUUID());

        assertThat(report.updatedCount()).isEqualTo(1);
        assertThat(report.skippedCount()).isEqualTo(3);
        assertThat(report.errors()).hasSize(3);
        assertThat(report.errors().get(0)).contains("12.5");
        assertThat(report.errors().get(1)).contains("-5");
        assertThat(report.errors().get(2)).contains("UNKNOWN-1");

        String line1FractionCsv = "STU-100,12.5\n";
        LabScoreService.LabScoreImportReport firstLineReport = labScoreService.importLabScores(
                new ByteArrayInputStream(line1FractionCsv.getBytes(StandardCharsets.UTF_8)), UUID.randomUUID());
        assertThat(firstLineReport.updatedCount()).isZero();
        assertThat(firstLineReport.skippedCount()).isEqualTo(1);
        assertThat(firstLineReport.errors().get(0)).contains("12.5");
    }

    @Test
    @DisplayName("Issue #34: setScore records real actor username and role in AuditService")
    void setScoreAuditsRealActor() {
        UserRepository userRepository = mock(UserRepository.class);
        AuditService auditService = mock(AuditService.class);
        ReflectionTestUtils.setField(labScoreService, "userRepository", userRepository);
        ReflectionTestUtils.setField(labScoreService, "auditService", auditService);

        UUID instructorId = UUID.randomUUID();
        User instructor = User.builder().id(instructorId).username("prof_ivanov").role(Role.INSTRUCTOR).build();

        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.empty());
        when(userRepository.findById(instructorId)).thenReturn(Optional.of(instructor));

        labScoreService.setScore(studentId, 55, true, "Checked", instructorId);

        verify(auditService).logEvent(
                eq(instructorId),
                eq("prof_ivanov"),
                eq("INSTRUCTOR"),
                eq("LAB_SCORE_UPDATE"),
                eq("STUDENT:" + studentId),
                eq("0"),
                eq("55"),
                isNull()
        );
    }

    @Test
    @DisplayName("Issue #60: recordLab(studentId, labNumber, score, accepted) populates proportional rawScore and defenseScore")
    void recordSummaryLabPopulatesProportionalBreakdownAndAccepts45Percent() {
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findByStudentIdAndLabNumber(studentId, 1)).thenReturn(Optional.empty());

        LabScoreService.LabSpec spec1 = LabScoreService.getLabSpec(1); // maxRaw = 8.0, maxDef = 2.0, maxTotal = 10.0
        assertThat(LabScoreService.isSummaryScoreAccepted(3.5, spec1)).isFalse();
        assertThat(LabScoreService.isSummaryScoreAccepted(4.0, spec1)).isTrue();
        assertThat(LabScoreService.isSummaryScoreAccepted(4.5, spec1)).isTrue();

        labScoreService.recordLab(studentId, 1, 4.5, true);

        verify(studentLabRepository).save(argThat(lab ->
                lab.isAccepted()
                        && Math.abs(lab.getScore() - 4.50) < 0.001
                        && Math.abs(lab.getRawScore() - 3.60) < 0.001
                        && Math.abs(lab.getDefenseScore() - 0.90) < 0.001
                        && Math.abs(lab.getMaxRawScore() - 8.0) < 0.001
                        && Math.abs(lab.getMaxDefenseScore() - 2.0) < 0.001
        ));
    }

    @Test
    @DisplayName("getAllLabScores returns students sorted alphabetically in Russian")
    void getAllLabScoresSortsStudentsAlphabetically() {
        Student yakovlev = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Яковлев")
                .firstName("Иван")
                .studentCode("STU-01")
                .build();
        Student elkin = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Ёлкин")
                .firstName("Сергей")
                .studentCode("STU-02")
                .build();
        Student egorov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Егоров")
                .firstName("Андрей")
                .studentCode("STU-03")
                .build();
        Student abramov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Абрамов")
                .firstName("Дмитрий")
                .studentCode("STU-04")
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(yakovlev, elkin, egorov, abramov));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(labScoreRepository.findAllByStudentIdIn(any())).thenReturn(List.of());

        var result = labScoreService.getAllLabScores("GLOBAL", null);

        assertThat(result).extracting(r -> r.studentName()).containsExactly(
                "Абрамов Дмитрий",
                "Егоров Андрей",
                "Ёлкин Сергей",
                "Яковлев Иван"
        );
    }

    @Test
    @DisplayName("getAllLabScores fallback branch sorts LabScore entries alphabetically in Russian")
    void getAllLabScoresFallbackBranchSortsAlphabetically() {
        Student yakovlev = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Яковлев")
                .firstName("Иван")
                .studentCode("STU-01")
                .build();
        Student abramov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Абрамов")
                .firstName("Дмитрий")
                .studentCode("STU-02")
                .build();

        LabScore lsYakovlev = LabScore.builder().student(yakovlev).score(50).build();
        LabScore lsAbramov = LabScore.builder().student(abramov).score(80).build();

        when(studentRepository.findAll()).thenReturn(List.of());
        when(labScoreRepository.findAll()).thenReturn(List.of(lsYakovlev, lsAbramov));

        var result = labScoreService.getAllLabScores("GLOBAL", null);

        assertThat(result).extracting(r -> r.studentName()).containsExactly(
                "Абрамов Дмитрий",
                "Яковлев Иван"
        );
    }

    @Test
    @DisplayName("Task 2: recordLabHistory skips no-op changes where |delta| < 0.005 and accepted unchanged")
    void recordLabHistorySkipsNoOp() {
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        labScoreService.setStudentLabHistoryRepository(historyRepo);

        labScoreService.recordLabHistory(
                student, 1, LabHistorySource.GRADEBOOK, 5.0, 5.002, 0.002, true, true, "No change", null, "Admin"
        );

        verify(historyRepo, never()).save(any());
    }

    @Test
    @DisplayName("Task 2: recordLab overload with source saves one IMPORT StudentLabHistory entry")
    void recordLabWithSourceSavesImportHistory() {
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        labScoreService.setStudentLabHistoryRepository(historyRepo);
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findByStudentIdAndLabNumber(studentId, 3)).thenReturn(Optional.empty());

        labScoreService.recordLab(studentId, 3, 10.0, true, LabHistorySource.IMPORT, "Импорт ведомости");

        verify(historyRepo, times(1)).save(argThat((StudentLabHistory h) ->
                h.getLabNumber() == 3
                        && h.getSource() == LabHistorySource.IMPORT
                        && h.getOldScore().doubleValue() == 0.0
                        && h.getNewScore().doubleValue() == 10.0
                        && h.getDelta().doubleValue() == 10.0
                        && Boolean.FALSE.equals(h.getOldAccepted())
                        && Boolean.TRUE.equals(h.getNewAccepted())
                        && "Импорт ведомости".equals(h.getReason())
        ));
    }

    @Test
    @DisplayName("Task 2: setEligibility logs ADMIN_CREDIT only for labs whose accepted changed from false to true")
    void setEligibilityLogsOnlyChangedLabs() {
        StudentLabHistoryRepository historyRepo = mock(StudentLabHistoryRepository.class);
        labScoreService.setStudentLabHistoryRepository(historyRepo);

        StudentLab lab1 = StudentLab.builder().student(student).labNumber(1).score(10.0).isAccepted(true).build();
        StudentLab lab2 = StudentLab.builder().student(student).labNumber(2).score(8.0).isAccepted(false).build();
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(List.of(lab1, lab2));
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.empty());

        labScoreService.setEligibility(studentId, true);

        // Lab 1 was already accepted -> must NOT be logged. Lab 2 + newly created Labs 3..8 -> 7 entries.
        verify(historyRepo, times(7)).save(argThat((StudentLabHistory h) ->
                h.getSource() == LabHistorySource.ADMIN_CREDIT
                        && Boolean.FALSE.equals(h.getOldAccepted())
                        && Boolean.TRUE.equals(h.getNewAccepted())
        ));
        verify(historyRepo, never()).save(argThat((StudentLabHistory h) -> h.getLabNumber() == 1));
    }

    @Test
    @DisplayName("Custom 3-lab curriculum excludes labs > 3 from final score and grants eligibility at 3/3")
    void customThreeLabCurriculumExcludesExtraLabsAndUsesThreeForEligibility() {
        AcademicGroup threeLabGroup = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("3-104")
                .maxLabs(3)
                .labConfigs(List.of(
                        new GroupCurriculum.GroupLabConfig(1, 8.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(2, 10.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(3, 10.0, 2.0)
                ))
                .build();
        Student groupStudent = Student.builder()
                .id(studentId)
                .studentCode("STU-100")
                .academicGroup(threeLabGroup)
                .build();
        List<StudentLab> labs = List.of(
                StudentLab.builder().student(groupStudent).labNumber(1).score(5.0).isAccepted(true).build(),
                StudentLab.builder().student(groupStudent).labNumber(2).score(6.0).isAccepted(true).build(),
                StudentLab.builder().student(groupStudent).labNumber(3).score(8.0).isAccepted(true).build(),
                StudentLab.builder().student(groupStudent).labNumber(4).score(10.0).isAccepted(false).build(),
                StudentLab.builder().student(groupStudent).labNumber(5).score(12.0).isAccepted(false).build()
        );
        LabScore staleSummary = LabScore.builder()
                .student(groupStudent)
                .score(41)
                .isEligible(false)
                .manualScoreOverride(false)
                .manualEligibilityOverride(false)
                .build();

        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(groupStudent));
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(labs);
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(staleSummary));

        assertThat(labScoreService.getFinalLabScore(studentId)).isEqualTo(19.0);
        assertThat(labScoreService.isEligible(studentId)).isTrue();
    }

    @Test
    @DisplayName("Expanded 10-lab curriculum revokes stale eligibility for 8/10 and records lab #9")
    void expandedTenLabCurriculumHandlesEligibilityAndLab9() {
        AcademicGroup tenLabGroup = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("ИБ-10")
                .maxLabs(10)
                .labConfigs(GroupCurriculum.buildDefaultLabConfigs(10))
                .build();
        Student groupStudent = Student.builder()
                .id(studentId)
                .studentCode("STU-10")
                .academicGroup(tenLabGroup)
                .build();
        List<StudentLab> eightLabs = new ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            eightLabs.add(StudentLab.builder().student(groupStudent).labNumber(i).score(10.0).isAccepted(true).build());
        }
        LabScore staleEligible = LabScore.builder()
                .student(groupStudent)
                .score(80)
                .isEligible(true)
                .manualEligibilityOverride(false)
                .build();

        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(groupStudent));
        when(studentLabRepository.findAllByStudentId(studentId)).thenReturn(eightLabs);
        when(labScoreRepository.findByStudentId(studentId)).thenReturn(Optional.of(staleEligible));

        assertThat(labScoreService.isEligible(studentId)).isFalse();

        when(studentLabRepository.findByStudentIdAndLabNumber(studentId, 9)).thenReturn(Optional.empty());
        labScoreService.recordLab(studentId, 9, 10.0, 2.0, 1.0);

        verify(studentLabRepository).save(argThat(lab ->
                lab.getLabNumber() == 9
                        && lab.isAccepted()
                        && Math.abs(lab.getMaxRawScore() - 10.0) < 0.001
                        && Math.abs(lab.getMaxDefenseScore() - 2.0) < 0.001
                        && Math.abs(lab.getScore() - 12.0) < 0.001
        ));
    }

    @Test
    @DisplayName("recalculateAggregatedLabScoresForGroup updates non-override LabScore and preserves manual overrides")
    void recalculateAggregatedLabScoresForGroupPreservesOverrides() {
        UUID groupId = UUID.randomUUID();
        AcademicGroup threeLabGroup = AcademicGroup.builder()
                .id(groupId)
                .name("3-104")
                .maxLabs(3)
                .labConfigs(List.of(
                        new GroupCurriculum.GroupLabConfig(1, 8.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(2, 10.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(3, 10.0, 2.0)
                ))
                .build();
        UUID autoId = UUID.randomUUID();
        UUID manualId = UUID.randomUUID();
        Student autoStudent = Student.builder().id(autoId).academicGroup(threeLabGroup).build();
        Student manualStudent = Student.builder().id(manualId).academicGroup(threeLabGroup).build();

        LabScore autoScore = LabScore.builder()
                .id(UUID.randomUUID())
                .student(autoStudent)
                .score(41)
                .isEligible(false)
                .manualScoreOverride(false)
                .manualEligibilityOverride(false)
                .build();
        LabScore manualScore = LabScore.builder()
                .id(UUID.randomUUID())
                .student(manualStudent)
                .score(30)
                .isEligible(false)
                .manualScoreOverride(true)
                .manualEligibilityOverride(true)
                .build();

        when(studentRepository.findByAcademicGroupId(groupId)).thenReturn(List.of(autoStudent, manualStudent));
        when(studentLabRepository.findAllByStudentId(autoId)).thenReturn(List.of(
                StudentLab.builder().student(autoStudent).labNumber(1).score(5.0).isAccepted(true).build(),
                StudentLab.builder().student(autoStudent).labNumber(2).score(6.0).isAccepted(true).build(),
                StudentLab.builder().student(autoStudent).labNumber(3).score(8.0).isAccepted(true).build(),
                StudentLab.builder().student(autoStudent).labNumber(4).score(15.0).isAccepted(false).build()
        ));
        when(labScoreRepository.findByStudentId(autoId)).thenReturn(Optional.of(autoScore));
        when(studentLabRepository.findAllByStudentId(manualId)).thenReturn(List.of(
                StudentLab.builder().student(manualStudent).labNumber(1).score(5.0).isAccepted(true).build(),
                StudentLab.builder().student(manualStudent).labNumber(2).score(6.0).isAccepted(true).build(),
                StudentLab.builder().student(manualStudent).labNumber(3).score(8.0).isAccepted(true).build()
        ));
        when(labScoreRepository.findByStudentId(manualId)).thenReturn(Optional.of(manualScore));

        labScoreService.recalculateAggregatedLabScoresForGroup(groupId);

        assertThat(autoScore.getScore()).isEqualTo(19);
        assertThat(autoScore.isEligible()).isTrue();
        verify(labScoreRepository).save(autoScore);
        assertThat(manualScore.getScore()).isEqualTo(30);
        assertThat(manualScore.isEligible()).isFalse();
        verify(labScoreRepository, never()).save(manualScore);
    }
}
