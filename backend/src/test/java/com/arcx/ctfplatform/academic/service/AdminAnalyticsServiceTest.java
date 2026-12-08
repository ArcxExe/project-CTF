package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AdminAnalyticsServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;
    @Mock
    private LeaderboardService leaderboardService;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private LabScoreRepository labScoreRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizQuestionRepository quizQuestionRepository;

    private AdminAnalyticsService adminAnalyticsService;

    @BeforeEach
    void setUp() {
        adminAnalyticsService = new AdminAnalyticsService(
                studentRepository,
                academicGroupRepository,
                leaderboardService,
                attemptRepository,
                ctfTaskRepository,
                labScoreRepository,
                quizAttemptRepository,
                testRepository
        );
    }

    @Test
    @DisplayName("AdminAnalyticsService formats recommendedGrade as 'Н/Д' when recommendedGrade is null (student not eligible)")
    void testNotEligibleStudentGradeMarker() {
        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Иван")
                .lastName("Иванов")
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));

        LeaderboardService.LeaderboardEntry entry = new LeaderboardService.LeaderboardEntry(
                sId,
                "ivan",
                "Группа 1",
                500,
                5,
                70.0,
                70.0,
                62.5,
                68.13,
                null, // not eligible -> null grade
                false
        );

        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(entry));
        when(labScoreRepository.findByStudentId(sId)).thenReturn(Optional.empty());

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        assertThat(summary.students()).hasSize(1);
        AdminAnalyticsService.StudentAnalytics sa = summary.students().get(0);
        assertThat(sa.recommendedGrade()).isEqualTo("Н/Д");
        assertThat(sa.fullName()).isEqualTo("Иван Иванов");
    }

    @Test
    @DisplayName("AdminAnalyticsService formats recommendedGrade as string digit when grade exists")
    void testEligibleStudentGrade() {
        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Петр")
                .lastName("Петров")
                .status(StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));

        LeaderboardService.LeaderboardEntry entry = new LeaderboardService.LeaderboardEntry(
                sId,
                "petr",
                "Группа 1",
                800,
                10,
                90.0,
                90.0,
                100.0,
                92.50,
                5,
                true
        );

        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(entry));
        when(labScoreRepository.findByStudentId(sId)).thenReturn(Optional.empty());

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        assertThat(summary.students()).hasSize(1);
        AdminAnalyticsService.StudentAnalytics sa = summary.students().get(0);
        assertThat(sa.recommendedGrade()).isEqualTo("5");
        assertThat(sa.isEligible()).isTrue();
        assertThat(sa.ctfCoeff()).isEqualTo(1.0);
        assertThat(sa.ctfNorm()).isEqualTo(40);
        assertThat(summary.metrics().ctfNorm()).isEqualTo(40);
        assertThat(summary.metrics().labAdmissionPercentage()).isEqualTo(100.0);
        assertThat(summary.metrics().grade5Count()).isEqualTo(1);
        assertThat(summary.metrics().grade2Count()).isZero();
    }

    @Test
    @DisplayName("AdminAnalyticsService uses dynamic ctfNorm from CourseSettingsService")
    void testDynamicCtfNormAppliedInAnalytics() {
        CourseSettingsService courseSettingsService = org.mockito.Mockito.mock(CourseSettingsService.class);
        when(courseSettingsService.getCtfNorm()).thenReturn(100);
        adminAnalyticsService.setCourseSettingsService(courseSettingsService);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Иван")
                .lastName("Норматив")
                .status(StudentStatus.ACTIVE)
                .build();
        when(studentRepository.findAll()).thenReturn(List.of(student));
        LeaderboardService.LeaderboardEntry entry = new LeaderboardService.LeaderboardEntry(
                sId, "ivan", "Группа 1", 50, 2, 100.0, 100.0, 50.0, 87.50, 5, true
        );
        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(entry));
        when(labScoreRepository.findByStudentId(sId)).thenReturn(Optional.empty());

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        assertThat(summary.metrics().ctfNorm()).isEqualTo(100);
        assertThat(summary.students()).hasSize(1);
        AdminAnalyticsService.StudentAnalytics sa = summary.students().get(0);
        assertThat(sa.ctfCoeff()).isEqualTo(0.50);
        assertThat(sa.ctfNorm()).isEqualTo(100);
    }

    @Test
    @DisplayName("StudentTestAnalytics calculates maxScore and percentage from question points without passing threshold")
    void testStudentTestAnalyticsMaxScoreAndPercentage() {
        adminAnalyticsService.setQuizQuestionRepository(quizQuestionRepository);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Иван")
                .lastName("Тестов")
                .status(StudentStatus.ACTIVE)
                .build();

        UUID testId = UUID.randomUUID();
        var kt1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("КТ 1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();

        QuizQuestion q1 = QuizQuestion.builder().id(UUID.randomUUID()).testId(testId).points(10).ordering(1).build();
        QuizQuestion q2 = QuizQuestion.builder().id(UUID.randomUUID()).testId(testId).points(30).ordering(2).build();
        QuizAttempt attempt = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testId)
                .status(QuizAttemptStatus.COMPLETED)
                .score(40.0)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(testRepository.findAll()).thenReturn(List.of(kt1));
        when(quizQuestionRepository.findAll()).thenReturn(List.of(q1, q2));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(attempt));

        List<AdminAnalyticsService.StudentTestAnalytics> rows = adminAnalyticsService.getStudentTestAnalytics(null, null);

        assertThat(rows).hasSize(1);
        AdminAnalyticsService.StudentTestAnalytics row = rows.get(0);
        assertThat(row.score()).isEqualTo(40);
        assertThat(row.maxScore()).isEqualTo(40);
        assertThat(row.percentage()).isEqualTo(100.0);
    }

    @Test
    @DisplayName("Issue #34: getStudentTestAnalytics deterministically prefers COMPLETED attempt with highest score")
    void testDeterministicQuizAttemptSelection() {
        adminAnalyticsService.setQuizQuestionRepository(quizQuestionRepository);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Анна")
                .lastName("Смирнова")
                .status(StudentStatus.ACTIVE)
                .build();

        UUID testId = UUID.randomUUID();
        var kt1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("КТ 1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();

        QuizQuestion q1 = QuizQuestion.builder().id(UUID.randomUUID()).testId(testId).points(50).ordering(1).build();
        QuizAttempt inProgress = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testId)
                .status(QuizAttemptStatus.IN_PROGRESS)
                .score(50.0)
                .startedAt(java.time.Instant.parse("2026-11-01T12:00:00Z"))
                .build();
        QuizAttempt lowerCompleted = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testId)
                .status(QuizAttemptStatus.COMPLETED)
                .score(30.0)
                .completedAt(java.time.Instant.parse("2026-11-01T10:00:00Z"))
                .build();
        QuizAttempt bestCompleted = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testId)
                .status(QuizAttemptStatus.COMPLETED)
                .score(45.0)
                .completedAt(java.time.Instant.parse("2026-11-01T11:00:00Z"))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(testRepository.findAll()).thenReturn(List.of(kt1));
        when(quizQuestionRepository.findAll()).thenReturn(List.of(q1));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(inProgress, lowerCompleted, bestCompleted));

        List<AdminAnalyticsService.StudentTestAnalytics> rows = adminAnalyticsService.getStudentTestAnalytics(null, null);

        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).status()).isEqualTo("COMPLETED");
        assertThat(rows.get(0).score()).isEqualTo(45);
    }

    @Test
    @DisplayName("Issue #28: DISQUALIFIED student has zeroed lab/KT/CTF metrics and does not inflate group averages or maxLab")
    void testDisqualifiedStudentZeroedInGroupAnalytics() {
        UUID disqId = UUID.randomUUID();
        Student disqStudent = Student.builder()
                .id(disqId)
                .firstName("Дисквал")
                .lastName("Студент")
                .status(StudentStatus.DISQUALIFIED)
                .kt1(25.0)
                .kt2(25.0)
                .build();

        com.arcx.ctfplatform.students.entity.lab.LabScore oldLabScore =
                com.arcx.ctfplatform.students.entity.lab.LabScore.builder()
                        .student(disqStudent)
                        .score(130)
                        .isEligible(true)
                        .build();

        LeaderboardService.LeaderboardEntry disqEntry = new LeaderboardService.LeaderboardEntry(
                disqId,
                "disq_user",
                "Группа 1",
                0,
                0,
                0.0,
                0.0,
                0.0,
                0.0,
                2,
                false
        );

        when(studentRepository.findAll()).thenReturn(List.of(disqStudent));
        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(disqEntry));
        when(labScoreRepository.findAllByStudentIdIn(List.of(disqId))).thenReturn(List.of(oldLabScore));

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        assertThat(summary.students()).hasSize(1);
        AdminAnalyticsService.StudentAnalytics sa = summary.students().get(0);
        assertThat(sa.labScore()).isZero();
        assertThat(sa.exactLabScore()).isZero();
        assertThat(sa.acceptedLabsCount()).isZero();
        assertThat(sa.isEligible()).isFalse();
        assertThat(sa.lPercent()).isZero();
        assertThat(sa.ktScore()).isZero();
        assertThat(sa.kPercent()).isZero();
        assertThat(sa.totalPoints()).isZero();
        assertThat(sa.ctfScore()).isZero();
        assertThat(sa.cPercent()).isZero();
        assertThat(sa.sScore()).isZero();
        assertThat(sa.recommendedGrade()).isEqualTo("2");
        assertThat(sa.numericGrade()).isEqualTo(2);

        assertThat(summary.metrics().maxLabScore()).isZero();
        assertThat(summary.metrics().avgLabScore()).isZero();
        assertThat(summary.metrics().avgKtScore()).isZero();
        assertThat(summary.metrics().avgKtPercent()).isZero();
        assertThat(summary.metrics().blockedOrDisqualifiedCount()).isEqualTo(1);
        assertThat(summary.metrics().grade2Count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Issue #62: respects manualScoreOverride (17 vs 17.4) and excludes OUT_OF_RATING/BLOCKED from averages & histogram")
    void testManualScoreOverrideAndNonRatedFilteringInGroupAnalytics() {
        com.arcx.ctfplatform.students.repository.lab.StudentLabRepository studentLabRepository =
                mock(com.arcx.ctfplatform.students.repository.lab.StudentLabRepository.class);
        com.arcx.ctfplatform.students.service.lab.LabScoreService labScoreService =
                new com.arcx.ctfplatform.students.service.lab.LabScoreService(
                        labScoreRepository,
                        mock(com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository.class),
                        studentLabRepository,
                        studentRepository
                );
        adminAnalyticsService.setLabScoreService(labScoreService);

        UUID activeId = UUID.randomUUID();
        Student active = Student.builder()
                .id(activeId).firstName("Иван").lastName("Рейтинговый").status(StudentStatus.ACTIVE).build();
        UUID oorId = UUID.randomUUID();
        Student outOfRating = Student.builder()
                .id(oorId).firstName("Олег").lastName("Вольнослушатель").status(StudentStatus.OUT_OF_RATING).build();
        UUID blockedId = UUID.randomUUID();
        Student blocked = Student.builder()
                .id(blockedId).firstName("Борис").lastName("Блок").status(StudentStatus.BLOCKED).build();

        com.arcx.ctfplatform.students.entity.lab.StudentLab sl1 =
                com.arcx.ctfplatform.students.entity.lab.StudentLab.builder()
                        .student(active).labNumber(1).score(17.4).isAccepted(true).build();
        com.arcx.ctfplatform.students.entity.lab.LabScore manualLs =
                com.arcx.ctfplatform.students.entity.lab.LabScore.builder()
                        .student(active).score(17).manualScoreOverride(true).isEligible(true).build();

        when(studentRepository.findAll()).thenReturn(List.of(active, outOfRating, blocked));
        when(studentLabRepository.findAllByStudentIdIn(any())).thenReturn(List.of(sl1));
        when(labScoreRepository.findAllByStudentIdIn(any())).thenReturn(List.of(manualLs));
        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(
                new LeaderboardService.LeaderboardEntry(activeId, "ivan", "Гр-1", 400, 4, 11.89, 80.0, 50.0, 38.45, 4, true),
                new LeaderboardService.LeaderboardEntry(oorId, "oleg", "Гр-1", 800, 8, 0.0, 0.0, 100.0, 25.0, null, false),
                new LeaderboardService.LeaderboardEntry(blockedId, "boris", "Гр-1", 0, 0, 0.0, 0.0, 0.0, 0.0, null, false)
        ));

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        AdminAnalyticsService.StudentAnalytics activeRow = summary.students().stream()
                .filter(r -> r.id().equals(activeId)).findFirst().orElseThrow();
        assertThat(activeRow.exactLabScore()).isEqualTo(17.0);

        // Averages and histogram count only active rated student (not OUT_OF_RATING or BLOCKED)
        assertThat(summary.metrics().avgLabScore()).isEqualTo(17.0);
        assertThat(summary.metrics().avgCtfScore()).isEqualTo(400.0);
        assertThat(summary.metrics().maxCtfScore()).isEqualTo(400);
        assertThat(summary.metrics().blockedOrDisqualifiedCount()).isEqualTo(1); // only BLOCKED, not OUT_OF_RATING
        assertThat(summary.metrics().grade4Count()).isEqualTo(1);
        assertThat(summary.metrics().grade2Count()).isZero();
    }
}
