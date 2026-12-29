package com.arcx.ctfplatform.academic.gradebook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.util.SimpleXlsxUtil;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.repository.UserRepository;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class GradebookServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;
    @Mock
    private StudentLabRepository studentLabRepository;
    @Mock
    private LabScoreRepository labScoreRepository;
    @Mock
    private LabScoreHistoryRepository labScoreHistoryRepository;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizQuestionRepository quizQuestionRepository;
    @Mock
    private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock
    private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeaderboardService leaderboardService;

    private LabScoreService labScoreService;
    private GradingService gradingService;
    private GradebookService gradebookService;

    private UUID groupId;
    private AcademicGroup group;
    private Student student;

    @BeforeEach
    void setUp() {
        labScoreService = new LabScoreService(
                labScoreRepository,
                labScoreHistoryRepository,
                studentLabRepository,
                studentRepository
        );
        gradingService = new GradingService(null);
        gradebookService = new GradebookService(
                studentRepository,
                academicGroupRepository,
                studentLabRepository,
                labScoreService,
                gradingService,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                userRepository,
                leaderboardService
        );

        groupId = UUID.randomUUID();
        group = AcademicGroup.builder().id(groupId).name("БИСТ-22-1").build();
        student = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Абитов")
                .firstName("Дамир")
                .middleName("Рамилевич")
                .studentCode("STU-01")
                .academicGroup(group)
                .pairNumber(1)
                .kt1(25.0)
                .kt2(20.0)
                .kt3(25.0)
                .kt4(20.0)
                .tokenInfo("Сдал")
                .status(StudentStatus.ACTIVE)
                .build();
    }

    @Test
    @DisplayName("Gradebook calculates exact regulation formulas for Labs, KT, TotalPoints, CTF coeff, S%, and Grade")
    void testGradebookRowCalculations() {
        List<StudentLab> labs = new ArrayList<>();
        double[] maxScores = {10, 12, 12, 15, 24, 28, 20, 22};
        for (int i = 1; i <= 8; i++) {
            labs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .score(maxScores[i - 1])
                    .isAccepted(true)
                    .build());
        }

        Attempt ctfAttempt = Attempt.builder()
                .studentId(student.getId())
                .isCorrect(true)
                .scoreAwarded(30)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(labs);
        when(attemptRepository.findAll()).thenReturn(List.of(ctfAttempt));
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);

        GradebookRowDto row = rows.get(0);
        assertThat(row.rowNumber()).isEqualTo(1);
        assertThat(row.pairNumber()).isEqualTo(1);
        assertThat(row.fullName()).isEqualTo("Абитов Дамир Рамилевич");
        assertThat(row.totalLab()).isEqualTo(143.0);
        assertThat(row.acceptedLabsCount()).isEqualTo(8);
        assertThat(row.isEligible()).isTrue();
        assertThat(row.lPercent()).isEqualTo(100.0);

        assertThat(row.kt1()).isEqualTo(25.0);
        assertThat(row.kt2()).isEqualTo(20.0);
        assertThat(row.kt3()).isEqualTo(25.0);
        assertThat(row.kt4()).isEqualTo(20.0);
        assertThat(row.totalKt()).isEqualTo(90.0);
        assertThat(row.kPercent()).isEqualTo(90.0);
        assertThat(row.totalPoints()).isEqualTo(233.0); // 143 + 90

        assertThat(row.ctfScore()).isEqualTo(30);
        assertThat(row.ctfCoeff()).isEqualTo(0.75); // 30 / 40
        assertThat(row.cPercent()).isEqualTo(75.0);
        assertThat(row.ctfNorm()).isEqualTo(40);
        assertThat(row.token()).isEqualTo("Сдал");

        // S = 0.50 * 100 + 0.25 * 90 + 0.25 * 75 = 50 + 22.5 + 18.75 = 91.25
        assertThat(row.sScore()).isEqualTo(91.25);
        assertThat(row.recommendedGrade()).isEqualTo(5);
        assertThat(row.grade()).isEqualTo(5);
    }

    @Test
    @DisplayName("Gradebook sets numeric grade = 2 and recommendedGrade = null when not all 8 labs are accepted")
    void testIneligibleStudentGetsNumericGrade2() {
        List<StudentLab> labs = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            labs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .score(15.0)
                    .isAccepted(true)
                    .build());
        }

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(labs);
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);
        GradebookRowDto row = rows.get(0);
        assertThat(row.acceptedLabsCount()).isEqualTo(7);
        assertThat(row.isEligible()).isFalse();
        assertThat(row.recommendedGrade()).isNull();
        assertThat(row.grade()).isEqualTo(2);
    }

    @Test
    @DisplayName("Export CSV and XLSX include UTF-8 BOM, all 24 Рейтинг columns (Оценка, Экзамен, Итоговая оценка), and MAX footer row")
    void testExportCsvAndXlsx() throws Exception {
        student.setExamScore(4);
        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        byte[] csvBytes = gradebookService.exportCsv(groupId, null);
        String csv = new String(csvBytes, StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFF№ п/п,Пара,ФИО студента,ЛР 1,ЛР 2,ЛР 3,ЛР 4,ЛР 5,ЛР 6,ЛР 7,ЛР 8,Общее ЛР,КТ 1,КТ 2,КТ 3,КТ 4,Общее КТ,Итог баллов,CTF,Токен,Успеваемость,Оценка,Экзамен,Итоговая оценка");
        assertThat(csv).contains("Абитов Дамир Рамилевич");
        assertThat(csv).contains(",2,4,4\n");
        assertThat(csv).contains(",,MAX,10.00,12.00,12.00,15.00,24.00,28.00,20.00,22.00,143.00,25,25,25,25,100.00,243.00,1.00,,100.00,5,5,5");

        byte[] xlsxBytes = gradebookService.exportXlsx(groupId, null);
        assertThat(SimpleXlsxUtil.isXlsxFile("rating_gradebook.xlsx", xlsxBytes)).isTrue();
        List<List<String>> parsedSheet = SimpleXlsxUtil.readSheet(new ByteArrayInputStream(xlsxBytes));
        assertThat(parsedSheet).hasSize(3); // Header + 1 student + MAX row
        assertThat(parsedSheet.get(0)).containsExactlyElementsOf(GradebookService.EXPORT_HEADERS);
        assertThat(parsedSheet.get(1).get(2)).isEqualTo("Абитов Дамир Рамилевич");
        assertThat(parsedSheet.get(1).get(21)).isEqualTo("2");
        assertThat(parsedSheet.get(1).get(22)).isEqualTo("4");
        assertThat(parsedSheet.get(1).get(23)).isEqualTo("4");
        assertThat(parsedSheet.get(2).get(2)).isEqualTo("MAX");
        assertThat(parsedSheet.get(2).get(11)).isEqualTo("143.0");
        assertThat(parsedSheet.get(2).get(17)).isEqualTo("243.0");
        assertThat(parsedSheet.get(2).get(21)).isEqualTo("5");
        assertThat(parsedSheet.get(2).get(22)).isEqualTo("5");
        assertThat(parsedSheet.get(2).get(23)).isEqualTo("5");
    }

    @Test
    @DisplayName("updateStudentGradebook updates pair, KT1..4, token, examScore, and lab scores")
    void testUpdateStudentGradebook() {
        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.empty());
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        GradebookUpdateRequest req = new GradebookUpdateRequest(
                2,
                Map.of(1, 10.0),
                Map.of(1, true),
                24.0,
                23.0,
                22.0,
                21.0,
                "TOK-777",
                5
        );

        GradebookRowDto updated = gradebookService.updateStudentGradebook(student.getId(), req);
        assertThat(updated.pairNumber()).isEqualTo(2);
        assertThat(updated.kt1()).isEqualTo(24.0);
        assertThat(updated.kt2()).isEqualTo(23.0);
        assertThat(updated.kt3()).isEqualTo(22.0);
        assertThat(updated.kt4()).isEqualTo(21.0);
        assertThat(updated.token()).isEqualTo("TOK-777");
        assertThat(updated.examScore()).isEqualTo(5);
        verify(studentLabRepository).save(any(StudentLab.class));
    }

    @Test
    @DisplayName("BUG-003 & BUG-005: Summary LabScore with 1 accepted StudentLab keeps acceptedLabsCount=1 and Lab 1=10.0")
    void testSummaryLabScoreWithOneAcceptedLabPreservesLabAndEligibility() {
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
        com.arcx.ctfplatform.students.entity.lab.LabScore summaryScore =
                com.arcx.ctfplatform.students.entity.lab.LabScore.builder()
                        .student(student)
                        .score(20)
                        .isEligible(false)
                        .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of(lab1));
        when(labScoreRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of(summaryScore));
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);
        GradebookRowDto row = rows.get(0);
        assertThat(row.labs().get(1).score()).isEqualTo(10.0);
        assertThat(row.labs().get(1).rawScore()).isEqualTo(8.0);
        assertThat(row.labs().get(1).defenseScore()).isEqualTo(2.0);
        assertThat(row.labs().get(1).accepted()).isTrue();
        assertThat(row.totalLab()).isEqualTo(20.0);
        assertThat(row.acceptedLabsCount()).isEqualTo(1);
        assertThat(row.isEligible()).isFalse();
        assertThat(row.grade()).isEqualTo(2);
    }

    @Test
    @DisplayName("Issue #24: getMyGradebookRow loads only single student data without findAll table scans")
    void getMyGradebookRowUsesSingleStudentQueriesWithoutFullScans() {
        UUID userId = UUID.randomUUID();
        student.setUserId(userId);
        com.arcx.ctfplatform.users.entity.User user = com.arcx.ctfplatform.users.entity.User.builder()
                .id(userId)
                .username("damir")
                .build();

        when(userRepository.findByUsername("damir")).thenReturn(Optional.of(user));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        Optional<GradebookRowDto> rowOpt = gradebookService.getMyGradebookRow("damir");

        assertThat(rowOpt).isPresent();
        assertThat(rowOpt.get().studentId()).isEqualTo(student.getId());
        verify(studentRepository, never()).findAll();
        verify(attemptRepository, never()).findAll();
        verify(quizAttemptRepository, never()).findAll();
        verify(academicGroupRepository, never()).findAll();
    }

    @Test
    @DisplayName("KT scores are not capped at 25 and K% is computed from actual published KT question max points")
    void testUncappedKtScoresAndDynamicMaxKt() {
        gradebookService.setQuizQuestionRepository(quizQuestionRepository);

        Student freshStudent = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Тестов")
                .firstName("Иван")
                .studentCode("STU-KT")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        UUID kt1Id = UUID.randomUUID();
        UUID kt2Id = UUID.randomUUID();
        UUID kt3Id = UUID.randomUUID();
        var kt1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1Id).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1).status(TestStatus.PUBLISHED).build();
        var kt2 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt2Id).title("КТ 2").type(TestType.CONTROL_POINT).ktNumber(2).status(TestStatus.PUBLISHED).build();
        var kt3 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt3Id).title("КТ 3").type(TestType.CONTROL_POINT).ktNumber(3).status(TestStatus.PUBLISHED).build();

        List<QuizQuestion> questions = List.of(
                QuizQuestion.builder().id(UUID.randomUUID()).testId(kt1Id).points(40).ordering(1).build(),
                QuizQuestion.builder().id(UUID.randomUUID()).testId(kt2Id).points(20).ordering(1).build(),
                QuizQuestion.builder().id(UUID.randomUUID()).testId(kt3Id).points(40).ordering(1).build()
        );

        List<QuizAttempt> quizAttempts = List.of(
                QuizAttempt.builder().studentId(freshStudent.getId()).quizId(kt1Id).status(QuizAttemptStatus.COMPLETED).score(40.0).build(),
                QuizAttempt.builder().studentId(freshStudent.getId()).quizId(kt3Id).status(QuizAttemptStatus.COMPLETED).score(10.0).build()
        );

        when(studentRepository.findAll()).thenReturn(List.of(freshStudent));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(freshStudent.getId()))).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(quizAttempts);
        when(testRepository.findAll()).thenReturn(List.of(kt1, kt2, kt3));
        when(quizQuestionRepository.findAll()).thenReturn(questions);
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);
        GradebookRowDto row = rows.get(0);

        assertThat(row.kt1()).isEqualTo(40.0);
        assertThat(row.kt2()).isEqualTo(0.0);
        assertThat(row.kt3()).isEqualTo(10.0);
        assertThat(row.kt4()).isEqualTo(0.0);
        assertThat(row.totalKt()).isEqualTo(50.0);
        assertThat(row.maxKt1()).isEqualTo(40.0);
        assertThat(row.maxKt2()).isEqualTo(20.0);
        assertThat(row.maxKt3()).isEqualTo(40.0);
        assertThat(row.maxKt4()).isEqualTo(0.0);
        assertThat(row.maxTotalKt()).isEqualTo(100.0);
        assertThat(row.maxTotalPoints()).isEqualTo(243.0);
        assertThat(row.kPercent()).isEqualTo(50.0);
    }

    @Test
    @DisplayName("Issue #28: DISQUALIFIED student has zeroed labs, KT, CTF, S%, isEligible=false, and grade=2")
    void testDisqualifiedStudentZeroedInGradebook() {
        student.setStatus(StudentStatus.DISQUALIFIED);
        student.setExamScore(5);

        List<StudentLab> labs = new ArrayList<>();
        double[] maxScores = {10, 12, 12, 15, 24, 28, 20, 22};
        for (int i = 1; i <= 8; i++) {
            labs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .score(maxScores[i - 1])
                    .isAccepted(true)
                    .build());
        }
        Attempt ctfAttempt = Attempt.builder()
                .studentId(student.getId())
                .isCorrect(true)
                .scoreAwarded(800)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(labs);
        when(attemptRepository.findAll()).thenReturn(List.of(ctfAttempt));
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);
        GradebookRowDto row = rows.get(0);

        assertThat(row.status()).isEqualTo("disqualified");
        assertThat(row.totalLab()).isZero();
        assertThat(row.acceptedLabsCount()).isZero();
        assertThat(row.isEligible()).isFalse();
        assertThat(row.lPercent()).isZero();
        assertThat(row.kt1()).isZero();
        assertThat(row.kt2()).isZero();
        assertThat(row.kt3()).isZero();
        assertThat(row.kt4()).isZero();
        assertThat(row.totalKt()).isZero();
        assertThat(row.kPercent()).isZero();
        assertThat(row.totalPoints()).isZero();
        assertThat(row.ctfScore()).isZero();
        assertThat(row.ctfCoeff()).isZero();
        assertThat(row.cPercent()).isZero();
        assertThat(row.sScore()).isZero();
        assertThat(row.recommendedGrade()).isEqualTo(2);
        assertThat(row.cumulativeGrade()).isEqualTo(2);
        assertThat(row.grade()).isEqualTo(2);
        assertThat(row.labs().get(1).score()).isZero();
        assertThat(row.labs().get(1).accepted()).isFalse();
    }

    @Test
    @DisplayName("Issue #28: Gradebook respects active competition sumTestPoints flag identically to Leaderboard")
    void testGradebookIncludesQuizPointsWhenSumTestPointsEnabled() {
        com.arcx.ctfplatform.competitions.repository.CompetitionRepository competitionRepository =
                org.mockito.Mockito.mock(com.arcx.ctfplatform.competitions.repository.CompetitionRepository.class);
        gradebookService.setCompetitionRepository(competitionRepository);

        UUID compId = UUID.randomUUID();
        com.arcx.ctfplatform.competitions.entity.Competition activeComp =
                com.arcx.ctfplatform.competitions.entity.Competition.builder()
                        .id(compId)
                        .status(com.arcx.ctfplatform.competitions.entity.CompetitionStatus.ACTIVE)
                        .sumTestPoints(true)
                        .build();
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));

        UUID lectureTestId = UUID.randomUUID();
        var lectureTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(lectureTestId)
                .competitionId(compId)
                .type(TestType.LECTURE)
                .build();
        QuizAttempt qa = QuizAttempt.builder()
                .studentId(student.getId())
                .quizId(lectureTestId)
                .status(QuizAttemptStatus.COMPLETED)
                .score(12.0)
                .build();
        Attempt attempt = Attempt.builder()
                .studentId(student.getId())
                .isCorrect(true)
                .scoreAwarded(8)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(qa));
        when(testRepository.findAll()).thenReturn(List.of(lectureTest));
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);
        assertThat(rows).hasSize(1);
        // 8 task + 12 quiz = 20 -> 20 / 40 = 0.50 (50.0%)
        assertThat(rows.get(0).ctfScore()).isEqualTo(20);
        assertThat(rows.get(0).ctfCoeff()).isEqualTo(0.50);
        assertThat(rows.get(0).cPercent()).isEqualTo(50.0);
    }

    @Test
    @DisplayName("Gradebook uses per-group ctfNorm and falls back to 40 without group")
    void testGradebookUsesPerGroupCtfNorm() {
        UUID customGroupId = UUID.randomUUID();
        AcademicGroup customGroup = AcademicGroup.builder().id(customGroupId).name("БИСТ-22-2").ctfNorm(100).build();
        Student customStudent = Student.builder()
                .id(UUID.randomUUID())
                .firstName("Пётр")
                .lastName("Петров")
                .studentCode("ST-2")
                .academicGroup(customGroup)
                .kt1(25.0).kt2(20.0).kt3(25.0).kt4(20.0)
                .status(StudentStatus.ACTIVE)
                .build();
        Student noGroupStudent = Student.builder()
                .id(UUID.randomUUID())
                .firstName("Олег")
                .lastName("Вольный")
                .studentCode("ST-3")
                .kt1(25.0).kt2(20.0).kt3(25.0).kt4(20.0)
                .status(StudentStatus.ACTIVE)
                .build();

        Attempt a1 = Attempt.builder().studentId(customStudent.getId()).isCorrect(true).scoreAwarded(50).build();
        Attempt a2 = Attempt.builder().studentId(noGroupStudent.getId()).isCorrect(true).scoreAwarded(20).build();

        when(studentRepository.findAll()).thenReturn(List.of(customStudent, noGroupStudent));
        when(academicGroupRepository.findAll()).thenReturn(List.of(customGroup));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of(a1, a2));
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(null, null);
        assertThat(rows).hasSize(2);
        GradebookRowDto rCustom = rows.stream().filter(r -> r.studentId().equals(customStudent.getId())).findFirst().orElseThrow();
        GradebookRowDto rNoGroup = rows.stream().filter(r -> r.studentId().equals(noGroupStudent.getId())).findFirst().orElseThrow();

        assertThat(rCustom.ctfNorm()).isEqualTo(100);
        assertThat(rCustom.ctfCoeff()).isEqualTo(0.50);
        assertThat(rCustom.cPercent()).isEqualTo(50.0);
        assertThat(rCustom.sScore()).isEqualTo(35.00);

        assertThat(rNoGroup.ctfNorm()).isEqualTo(40);
        assertThat(rNoGroup.ctfCoeff()).isEqualTo(0.50);
        assertThat(rNoGroup.cPercent()).isEqualTo(50.0);
    }

    @Test
    @DisplayName("Issue #28: updateLabDetail preserves penaltyCoefficient = 0.0 and buildRowForStudent returns 0.0")
    void testPenaltyCoefficientZeroIsPreserved() {
        StudentLab savedLab = StudentLab.builder()
                .student(student)
                .labNumber(1)
                .rawScore(8.0)
                .maxRawScore(8.0)
                .defenseScore(2.0)
                .maxDefenseScore(2.0)
                .penaltyCoefficient(0.0)
                .score(0.0)
                .isAccepted(true)
                .build();

        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.empty());
        when(studentLabRepository.save(any(StudentLab.class))).thenAnswer(inv -> inv.getArgument(0));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(savedLab));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        LabDetailUpdateRequest req = new LabDetailUpdateRequest(student.getId(), 1, 8.0, 2.0, 0.0, null);
        GradebookRowDto updated = gradebookService.updateLabDetail(req);

        org.mockito.ArgumentCaptor<StudentLab> labCaptor = org.mockito.ArgumentCaptor.forClass(StudentLab.class);
        verify(studentLabRepository).save(labCaptor.capture());
        assertThat(labCaptor.getValue().getPenaltyCoefficient()).isEqualTo(0.0);
        assertThat(labCaptor.getValue().getScore()).isEqualTo(0.0);
        assertThat(updated.labs().get(1).penaltyCoefficient()).isEqualTo(0.0);
        assertThat(updated.labs().get(1).score()).isEqualTo(0.0);

        org.junit.jupiter.api.Assertions.assertThrows(
                IllegalArgumentException.class,
                () -> gradebookService.updateLabDetail(
                        new LabDetailUpdateRequest(student.getId(), 1, 8.0, 2.0, -0.1, null)
                )
        );
    }

    @Test
    @DisplayName("Issue #28: examScore can be explicitly cleared via clearExamScore or JSON null, while omitted keeps value")
    void testExamScoreClearAndJsonDeserialization() throws Exception {
        tools.jackson.databind.ObjectMapper mapper = tools.jackson.databind.json.JsonMapper.builder().build();

        GradebookUpdateRequest nullInJson = mapper.readValue("{\"examScore\": null}", GradebookUpdateRequest.class);
        assertThat(nullInJson.examScore()).isNull();
        assertThat(nullInJson.clearExamScore()).isTrue();

        GradebookUpdateRequest omittedInJson = mapper.readValue("{\"kt1\": 18.5}", GradebookUpdateRequest.class);
        assertThat(omittedInJson.examScore()).isNull();
        assertThat(omittedInJson.clearExamScore()).isNull();
        assertThat(omittedInJson.kt1()).isEqualTo(18.5);

        student.setExamScore(4);
        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        // Omitted examScore preserves 4
        GradebookRowDto kept = gradebookService.updateStudentGradebook(student.getId(), omittedInJson);
        assertThat(kept.examScore()).isEqualTo(4);

        // Explicit clear sets examScore to null
        GradebookRowDto cleared = gradebookService.updateStudentGradebook(student.getId(), nullInJson);
        assertThat(cleared.examScore()).isNull();
        assertThat(student.getExamScore()).isNull();

        // Out-of-range exam grades are rejected (only 2..5 allowed)
        for (int invalid : List.of(0, 1, 6, 85)) {
            GradebookUpdateRequest invalidReq = new GradebookUpdateRequest(
                    null, null, null, null, null, null, null, null, invalid
            );
            org.junit.jupiter.api.Assertions.assertThrows(
                    IllegalArgumentException.class,
                    () -> gradebookService.updateStudentGradebook(student.getId(), invalidReq)
            );
        }
    }

    @Test
    @DisplayName("Cumulative grade stays independent from exam, while final grade is max(cumulative, exam) when eligible")
    void testCumulativeAndFinalGradeWithExamGrade() {
        List<StudentLab> fullLabs = new ArrayList<>();
        double[] maxScores = {10, 12, 12, 15, 24, 28, 20, 22};
        for (int i = 1; i <= 8; i++) {
            fullLabs.add(StudentLab.builder()
                    .student(student)
                    .labNumber(i)
                    .score(maxScores[i - 1] * 0.5)
                    .isAccepted(true)
                    .build());
        }
        // S = 0.50*50 + 0.25*90 + 0.25*0 = 47.5 -> cumulative 2; raise KT to 100 and labs to 70%
        student.setKt1(25.0);
        student.setKt2(25.0);
        student.setKt3(25.0);
        student.setKt4(25.0);
        for (int i = 0; i < 8; i++) {
            fullLabs.get(i).setScore(maxScores[i] * 0.6); // L=60%
        }
        // S = 0.50*60 + 0.25*100 + 0.25*0 = 55% -> cumulative grade 3
        student.setExamScore(4);

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(fullLabs);
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        GradebookRowDto raisedRow = gradebookService.getGradebook(groupId, null).get(0);
        assertThat(raisedRow.cumulativeGrade()).isEqualTo(3);
        assertThat(raisedRow.examScore()).isEqualTo(4);
        assertThat(raisedRow.grade()).isEqualTo(4);

        // Cumulative 4 with exam 3 -> cumulative 4, final 4 (exam does not lower grade)
        for (int i = 0; i < 8; i++) {
            fullLabs.get(i).setScore(maxScores[i] * 0.9); // L=90% -> S=70% -> cumulative 4
        }
        student.setExamScore(3);
        GradebookRowDto preservedRow = gradebookService.getGradebook(groupId, null).get(0);
        assertThat(preservedRow.cumulativeGrade()).isEqualTo(4);
        assertThat(preservedRow.examScore()).isEqualTo(3);
        assertThat(preservedRow.grade()).isEqualTo(4);

        // Ineligible student (cumulative 2) with exam 5 -> cumulative 2, final 5
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of());
        student.setExamScore(5);
        GradebookRowDto ineligibleRow = gradebookService.getGradebook(groupId, null).get(0);
        assertThat(ineligibleRow.isEligible()).isFalse();
        assertThat(ineligibleRow.cumulativeGrade()).isEqualTo(2);
        assertThat(ineligibleRow.examScore()).isEqualTo(5);
        assertThat(ineligibleRow.grade()).isEqualTo(5);
        assertThat(ineligibleRow.recommendedGrade()).isEqualTo(5);

        // Eligible student with cumulative 5 and exam 2 -> cumulative 5, final 5
        for (int i = 0; i < 8; i++) {
            fullLabs.get(i).setScore(maxScores[i]); // L=100%, K=100%, S=75% -> raise or check honors
        }
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(fullLabs);
        Attempt ctfAttempt = Attempt.builder().studentId(student.getId()).isCorrect(true).scoreAwarded(40).build();
        when(attemptRepository.findAll()).thenReturn(List.of(ctfAttempt));
        student.setExamScore(2);
        GradebookRowDto fiveWithTwoExam = gradebookService.getGradebook(groupId, null).get(0);
        assertThat(fiveWithTwoExam.cumulativeGrade()).isEqualTo(5);
        assertThat(fiveWithTwoExam.examScore()).isEqualTo(2);
        assertThat(fiveWithTwoExam.grade()).isEqualTo(5);
    }

    @Test
    @DisplayName("Issue #28: Direct lab score edit recalculates rawScore/defenseScore and accepted; unchanged score preserves breakdown")
    void testDirectLabScoreEditRecalculatesBreakdownAndAccepted() {
        StudentLab failedLab1 = StudentLab.builder()
                .student(student)
                .labNumber(1)
                .rawScore(1.6)
                .maxRawScore(8.0)
                .defenseScore(0.4)
                .maxDefenseScore(2.0)
                .penaltyCoefficient(1.0)
                .score(2.0)
                .isAccepted(false)
                .build();
        StudentLab detailedLab2 = StudentLab.builder()
                .student(student)
                .labNumber(2)
                .rawScore(10.0)
                .maxRawScore(10.0)
                .defenseScore(2.0)
                .maxDefenseScore(2.0)
                .penaltyCoefficient(0.85)
                .score(10.2)
                .isAccepted(true)
                .build();

        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(failedLab1));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(detailedLab2));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(failedLab1, detailedLab2));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        GradebookUpdateRequest req = new GradebookUpdateRequest(
                null,
                Map.of(1, 9.0, 2, 10.2),
                null,
                null,
                null,
                null,
                null,
                null,
                null
        );

        gradebookService.updateStudentGradebook(student.getId(), req);

        // Lab 1 was raised from 2.0 -> 9.0: rawScore/defenseScore recalculated and accepted becomes true
        assertThat(failedLab1.getScore()).isEqualTo(9.0);
        assertThat(failedLab1.getRawScore()).isEqualTo(7.2);
        assertThat(failedLab1.getDefenseScore()).isEqualTo(1.8);
        assertThat(failedLab1.getPenaltyCoefficient()).isEqualTo(1.0);
        assertThat(failedLab1.isAccepted()).isTrue();

        // Lab 2 score did not change (10.2): existing detailed breakdown and penaltyCoefficient preserved
        assertThat(detailedLab2.getRawScore()).isEqualTo(10.0);
        assertThat(detailedLab2.getDefenseScore()).isEqualTo(2.0);
        assertThat(detailedLab2.getPenaltyCoefficient()).isEqualTo(0.85);
        assertThat(detailedLab2.isAccepted()).isTrue();
    }

    @Test
    @DisplayName("Issue #28: Token exceeding 64 characters throws IllegalArgumentException")
    void testTokenLengthValidation() {
        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        String tooLongToken = "A".repeat(65);
        GradebookUpdateRequest req = new GradebookUpdateRequest(
                null, null, null, null, null, null, null, tooLongToken, null
        );

        org.junit.jupiter.api.Assertions.assertThrows(
                IllegalArgumentException.class,
                () -> gradebookService.updateStudentGradebook(student.getId(), req)
        );
        verify(studentRepository, never()).save(any());
    }

    @Test
    @DisplayName("Issue #48 & #50: getMyGradebookRow computes full course KtMaxProfile and reserves unpublished KT slots")
    void testGetMyGradebookRowUsesAllPublishedKtTestsAndReservesFutureSlots() {
        gradebookService.setQuizQuestionRepository(quizQuestionRepository);

        UUID userId = UUID.randomUUID();
        Student s = Student.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .lastName("Петров")
                .firstName("Алексей")
                .studentCode("STU-48")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();
        com.arcx.ctfplatform.users.entity.User user = com.arcx.ctfplatform.users.entity.User.builder()
                .id(userId)
                .username("petrov")
                .build();

        UUID kt1Id = UUID.randomUUID();
        UUID kt2Id = UUID.randomUUID();
        UUID kt3Id = UUID.randomUUID();
        UUID kt4Id = UUID.randomUUID();
        var kt1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1Id).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1).status(TestStatus.PUBLISHED).build();
        var kt2 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt2Id).title("КТ 2").type(TestType.CONTROL_POINT).ktNumber(2).status(TestStatus.PUBLISHED).build();
        var kt3Draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt3Id).title("КТ 3").type(TestType.CONTROL_POINT).ktNumber(3).status(TestStatus.DRAFT).build();
        var kt4Draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt4Id).title("КТ 4").type(TestType.CONTROL_POINT).ktNumber(4).status(TestStatus.DRAFT).build();

        List<QuizQuestion> questions = List.of(
                QuizQuestion.builder().id(UUID.randomUUID()).testId(kt1Id).points(25).ordering(1).build(),
                QuizQuestion.builder().id(UUID.randomUUID()).testId(kt2Id).points(25).ordering(1).build()
        );
        QuizAttempt qa1 = QuizAttempt.builder()
                .studentId(s.getId()).quizId(kt1Id).status(QuizAttemptStatus.COMPLETED).score(25.0).build();

        when(userRepository.findByUsername("petrov")).thenReturn(Optional.of(user));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(s));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentRepository.findByAcademicGroupId(groupId)).thenReturn(List.of(s));
        when(attemptRepository.findAllByStudentId(s.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(s.getId())).thenReturn(List.of(qa1));
        when(quizAttemptRepository.findAllByTestType(TestType.CONTROL_POINT)).thenReturn(List.of(qa1));
        when(testRepository.findAll()).thenReturn(List.of(kt1, kt2, kt3Draft, kt4Draft));
        when(quizQuestionRepository.findAllByTestIdIn(any())).thenReturn(questions);
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(s.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(s.getId())).thenReturn(List.of());
        when(studentLabRepository.findAllByStudentId(s.getId())).thenReturn(List.of());

        GradebookRowDto row = gradebookService.getMyGradebookRow("petrov").orElseThrow();
        // KT1=25, KT2=25 published, KT3..4 DRAFT reserve 25 each -> maxTotalKt = 100, K% = 25% (not 100%)
        assertThat(row.maxTotalKt()).isEqualTo(100.0);
        assertThat(row.totalKt()).isEqualTo(25.0);
        assertThat(row.kPercent()).isEqualTo(25.0);
    }

    @Test
    @DisplayName("Issue #50 & #110: Manual KT override can lower online quiz score, and KT > 100 is rejected")
    void testManualKtOverrideCanLowerOnlineScoreAndRejectsAbove100() {
        gradebookService.setQuizQuestionRepository(quizQuestionRepository);

        Student s = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Сидоров")
                .firstName("Олег")
                .studentCode("STU-50")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        UUID kt1Id = UUID.randomUUID();
        var kt1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(kt1Id).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1).status(TestStatus.PUBLISHED).build();
        var kt2Draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("КТ 2").type(TestType.CONTROL_POINT).ktNumber(2).status(TestStatus.DRAFT).build();
        var kt3Draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("КТ 3").type(TestType.CONTROL_POINT).ktNumber(3).status(TestStatus.DRAFT).build();
        var kt4Draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("КТ 4").type(TestType.CONTROL_POINT).ktNumber(4).status(TestStatus.DRAFT).build();
        QuizQuestion q1 = QuizQuestion.builder().id(UUID.randomUUID()).testId(kt1Id).points(10).ordering(1).build();
        QuizAttempt qa1 = QuizAttempt.builder()
                .studentId(s.getId()).quizId(kt1Id).status(QuizAttemptStatus.COMPLETED).score(10.0).build();

        when(studentRepository.findById(s.getId())).thenReturn(Optional.of(s));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentRepository.findByAcademicGroupId(groupId)).thenReturn(List.of(s));
        when(studentLabRepository.findAllByStudentId(s.getId())).thenReturn(List.of());
        when(attemptRepository.findAllByStudentId(s.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(s.getId())).thenReturn(List.of(qa1));
        when(quizAttemptRepository.findAllByTestType(TestType.CONTROL_POINT)).thenReturn(List.of(qa1));
        when(testRepository.findAll()).thenReturn(List.of(kt1, kt2Draft, kt3Draft, kt4Draft));
        when(quizQuestionRepository.findAllByTestIdIn(any())).thenReturn(List.of(q1));
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(s.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(s.getId())).thenReturn(List.of());

        // Lower kt1 from 10.0 to 5.0 via gradebook
        GradebookUpdateRequest lowerReq = new GradebookUpdateRequest(
                null, null, null, 5.0, 0.0, 0.0, 0.0, null, null
        );
        GradebookRowDto updated = gradebookService.updateStudentGradebook(s.getId(), lowerReq);
        assertThat(s.isKt1ManualOverride()).isTrue();
        assertThat(s.isKt2ManualOverride()).isFalse(); // unchanged 0.0 must NOT lock future online KT 2!
        assertThat(updated.kt1()).isEqualTo(5.0);
        // KT1=10 published + KT2..4 DRAFT reserved (25 each) => maxTotalKt = 85.0
        assertThat(updated.maxTotalKt()).isEqualTo(85.0);

        // KT > 100 must throw IllegalArgumentException
        GradebookUpdateRequest overflowReq = new GradebookUpdateRequest(
                null, null, null, 150.0, null, null, null, null, null
        );
        org.junit.jupiter.api.Assertions.assertThrows(
                IllegalArgumentException.class,
                () -> gradebookService.updateStudentGradebook(s.getId(), overflowReq)
        );
    }

    @Test
    @DisplayName("getMyGroupGradebook returns all students in viewer's group with token and studentCode stripped")
    void getMyGroupGradebookReturnsBoundGroupWithoutTokenOrStudentCode() {
        UUID userId = UUID.randomUUID();
        student.setUserId(userId);
        student.setExamScore(5);

        Student classmate = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Борисов")
                .firstName("Иван")
                .studentCode("STU-02")
                .academicGroup(group)
                .pairNumber(2)
                .kt1(20.0)
                .tokenInfo("SECRET-TOKEN-2")
                .examScore(4)
                .status(StudentStatus.ACTIVE)
                .build();

        AcademicGroup otherGroup = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("БИСТ-22-2")
                .build();
        Student outsider = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Чужой")
                .firstName("Студент")
                .studentCode("STU-99")
                .academicGroup(otherGroup)
                .tokenInfo("OUTSIDER-TOK")
                .status(StudentStatus.ACTIVE)
                .build();

        com.arcx.ctfplatform.users.entity.User user = com.arcx.ctfplatform.users.entity.User.builder()
                .id(userId)
                .username("damir")
                .build();

        when(userRepository.findByUsername("damir")).thenReturn(Optional.of(user));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(studentRepository.findAll()).thenReturn(List.of(student, classmate, outsider));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group, otherGroup));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getMyGroupGradebook("damir");

        assertThat(rows).hasSize(2);
        assertThat(rows).extracting(GradebookRowDto::studentId)
                .containsExactlyInAnyOrder(student.getId(), classmate.getId());
        assertThat(rows).allSatisfy(row -> {
            assertThat(row.token()).isNull();
            assertThat(row.studentCode()).isNull();
            assertThat(row.groupName()).isEqualTo("БИСТ-22-1");
        });
        GradebookRowDto viewerRow = rows.stream()
                .filter(r -> r.studentId().equals(student.getId()))
                .findFirst()
                .orElseThrow();
        assertThat(viewerRow.fullName()).isEqualTo("Абитов Дамир Рамилевич");
        assertThat(viewerRow.pairNumber()).isEqualTo(1);
        assertThat(viewerRow.totalKt()).isEqualTo(90.0);
        assertThat(viewerRow.examScore()).isEqualTo(5);
    }

    @Test
    @DisplayName("getMyGroupGradebook returns empty list for unknown user or blocked/pending student")
    void getMyGroupGradebookReturnsEmptyForUnauthorizedOrBlockedStudent() {
        when(userRepository.findByUsername("unknown")).thenReturn(Optional.empty());
        assertThat(gradebookService.getMyGroupGradebook("unknown")).isEmpty();

        UUID blockedUserId = UUID.randomUUID();
        com.arcx.ctfplatform.users.entity.User blockedUser = com.arcx.ctfplatform.users.entity.User.builder()
                .id(blockedUserId)
                .username("blocked")
                .build();
        student.setUserId(blockedUserId);
        student.setStatus(StudentStatus.BLOCKED);
        when(userRepository.findByUsername("blocked")).thenReturn(Optional.of(blockedUser));
        when(studentRepository.findByUserId(blockedUserId)).thenReturn(Optional.of(student));

        assertThat(gradebookService.getMyGroupGradebook("blocked")).isEmpty();

        student.setStatus(StudentStatus.PENDING_BINDING_VERIFICATION);
        assertThat(gradebookService.getMyGroupGradebook("blocked")).isEmpty();
    }

    @Test
    @DisplayName("getMyGroupGradebook falls back to single sanitized row when student has no bound group")
    void getMyGroupGradebookFallsBackToSingleRowWithoutGroup() {
        UUID userId = UUID.randomUUID();
        student.setUserId(userId);
        student.setAcademicGroup(null);
        com.arcx.ctfplatform.users.entity.User user = com.arcx.ctfplatform.users.entity.User.builder()
                .id(userId)
                .username("damir")
                .build();

        when(userRepository.findByUsername("damir")).thenReturn(Optional.of(user));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getMyGroupGradebook("damir");

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).studentId()).isEqualTo(student.getId());
        assertThat(rows.get(0).token()).isNull();
        assertThat(rows.get(0).studentCode()).isNull();
    }

    @Test
    @DisplayName("getGradebook sorts students alphabetically in Russian regardless of pairNumber and assigns sequential rowNumber")
    void getGradebookSortsAlphabeticallyRegardlessOfPairNumber() {
        Student yakovlev = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Яковлев")
                .firstName("Иван")
                .studentCode("STU-01")
                .academicGroup(group)
                .pairNumber(1)
                .status(StudentStatus.ACTIVE)
                .build();
        Student zhukov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Жуков")
                .firstName("Пётр")
                .studentCode("STU-02")
                .academicGroup(group)
                .pairNumber(null)
                .status(StudentStatus.ACTIVE)
                .build();
        Student elkin = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Ёлкин")
                .firstName("Сергей")
                .studentCode("STU-03")
                .academicGroup(group)
                .pairNumber(2)
                .status(StudentStatus.ACTIVE)
                .build();
        Student egorov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Егоров")
                .firstName("Андрей")
                .studentCode("STU-04")
                .academicGroup(group)
                .pairNumber(3)
                .status(StudentStatus.ACTIVE)
                .build();
        Student abramov = Student.builder()
                .id(UUID.randomUUID())
                .lastName("Абрамов")
                .firstName("Дмитрий")
                .studentCode("STU-05")
                .academicGroup(group)
                .pairNumber(2)
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(yakovlev, zhukov, elkin, egorov, abramov));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(null, null);

        assertThat(rows).extracting(GradebookRowDto::fullName).containsExactly(
                "Абрамов Дмитрий",
                "Егоров Андрей",
                "Ёлкин Сергей",
                "Жуков Пётр",
                "Яковлев Иван"
        );
        assertThat(rows).extracting(GradebookRowDto::rowNumber).containsExactly(1, 2, 3, 4, 5);
    }

    @Test
    @DisplayName("Task 2: updateStudentGradebook logs GRADEBOOK once per changed lab and skips unchanged labs")
    void updateStudentGradebookLogsOnlyChangedLabs() {
        StudentLabHistoryRepository historyRepo = org.mockito.Mockito.mock(StudentLabHistoryRepository.class);
        labScoreService.setStudentLabHistoryRepository(historyRepo);

        StudentLab lab1 = StudentLab.builder()
                .student(student).labNumber(1).score(5.0).maxRawScore(8.0).maxDefenseScore(2.0).isAccepted(true).build();
        StudentLab lab2 = StudentLab.builder()
                .student(student).labNumber(2).score(10.0).maxRawScore(10.0).maxDefenseScore(2.0).isAccepted(true).build();

        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(lab2));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(lab1, lab2));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        GradebookUpdateRequest req = new GradebookUpdateRequest(
                null, Map.of(1, 8.0, 2, 10.0), null, null, null, null, null, null, null
        );
        gradebookService.updateStudentGradebook(student.getId(), req);

        verify(historyRepo, org.mockito.Mockito.times(1)).save(org.mockito.ArgumentMatchers.argThat((StudentLabHistory h) ->
                h.getLabNumber() == 1
                        && h.getSource() == LabHistorySource.GRADEBOOK
                        && h.getOldScore().doubleValue() == 5.0
                        && h.getNewScore().doubleValue() == 8.0
                        && h.getDelta().doubleValue() == 3.0
        ));
    }

    @Test
    @DisplayName("Task 2: updateLabDetail logs exactly 1 DEFENSE entry with breakdown and acceptedOverride")
    void updateLabDetailLogsExactlyOneDefenseEntry() {
        StudentLabHistoryRepository historyRepo = org.mockito.Mockito.mock(StudentLabHistoryRepository.class);
        labScoreService.setStudentLabHistoryRepository(historyRepo);

        StudentLab existing = StudentLab.builder()
                .student(student).labNumber(1).rawScore(4.0).maxRawScore(8.0)
                .defenseScore(1.0).maxDefenseScore(2.0).penaltyCoefficient(1.0).score(5.0).isAccepted(false).build();

        when(studentRepository.findById(student.getId())).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(existing));
        when(studentLabRepository.findAllByStudentId(student.getId())).thenReturn(List.of(existing));
        when(attemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(student.getId())).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId())).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAllByStudentId(student.getId())).thenReturn(List.of());

        LabDetailUpdateRequest req = new LabDetailUpdateRequest(student.getId(), 1, 8.0, 2.0, 0.9, false);
        gradebookService.updateLabDetail(req);

        org.mockito.ArgumentCaptor<StudentLabHistory> captor = org.mockito.ArgumentCaptor.forClass(StudentLabHistory.class);
        verify(historyRepo, org.mockito.Mockito.times(1)).save(captor.capture());
        StudentLabHistory saved = captor.getValue();
        assertThat(saved.getSource()).isEqualTo(LabHistorySource.DEFENSE);
        assertThat(saved.getLabNumber()).isEqualTo(1);
        assertThat(saved.getOldScore().doubleValue()).isEqualTo(5.0);
        assertThat(saved.getNewScore().doubleValue()).isEqualTo(9.0);
        assertThat(saved.getDelta().doubleValue()).isEqualTo(4.0);
        assertThat(saved.getOldAccepted()).isFalse();
        assertThat(saved.getNewAccepted()).isFalse();
        assertThat(saved.getReason()).contains("Выполнение");
        assertThat(saved.getReason()).contains("защита");
        assertThat(saved.getReason()).contains("коэфф.");
    }

    @Test
    @DisplayName("getGradebook for custom 3-lab / 2-KT group excludes old labs > 3 and computes 19/34 (55.88%) with eligibility true")
    void getGradebookRespectsCustomThreeLabTwoKtCurriculum() {
        AcademicGroup customGroup = AcademicGroup.builder()
                .id(groupId)
                .name("3-104")
                .maxLabs(3)
                .ktCount(2)
                .labConfigs(List.of(
                        new GroupCurriculum.GroupLabConfig(1, 8.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(2, 10.0, 2.0),
                        new GroupCurriculum.GroupLabConfig(3, 10.0, 2.0)
                ))
                .ktConfigs(List.of(
                        new GroupCurriculum.GroupKtConfig(1, 20.0),
                        new GroupCurriculum.GroupKtConfig(2, 30.0)
                ))
                .build();
        student.setAcademicGroup(customGroup);

        List<StudentLab> labs = List.of(
                StudentLab.builder().student(student).labNumber(1).score(5.0).isAccepted(true).build(),
                StudentLab.builder().student(student).labNumber(2).score(6.0).isAccepted(true).build(),
                StudentLab.builder().student(student).labNumber(3).score(8.0).isAccepted(true).build(),
                StudentLab.builder().student(student).labNumber(4).score(10.0).isAccepted(false).build(),
                StudentLab.builder().student(student).labNumber(5).score(12.0).isAccepted(false).build()
        );

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(customGroup));
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of());
        when(testRepository.findAll()).thenReturn(List.of());
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of());
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of());
        when(studentLabRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(labs);
        when(labScoreRepository.findAllByStudentIdIn(List.of(student.getId()))).thenReturn(List.of());

        List<GradebookRowDto> rows = gradebookService.getGradebook(groupId, null);

        assertThat(rows).hasSize(1);
        GradebookRowDto row = rows.get(0);
        assertThat(row.labs().keySet()).containsExactly(1, 2, 3);
        assertThat(row.totalLab()).isEqualTo(19.0);
        assertThat(row.lPercent()).isEqualTo(55.88);
        assertThat(row.acceptedLabsCount()).isEqualTo(3);
        assertThat(row.isEligible()).isTrue();
        assertThat(row.labsCount()).isEqualTo(3);
        assertThat(row.ktCount()).isEqualTo(2);
    }
}
