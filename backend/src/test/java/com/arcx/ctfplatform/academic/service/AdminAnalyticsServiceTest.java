package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.entity.StudentTaskOpen;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.attempts.repository.StudentTaskOpenRepository;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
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

import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
    @DisplayName("AdminAnalyticsService uses per-group ctfNorm for each student")
    void testPerGroupCtfNormAppliedInAnalytics() {
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("Группа 1").ctfNorm(100).build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("Группа 2").ctfNorm(50).build();

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        Student s1 = Student.builder()
                .id(s1Id).firstName("Иван").lastName("Первый").academicGroup(g1).status(StudentStatus.ACTIVE).build();
        Student s2 = Student.builder()
                .id(s2Id).firstName("Пётр").lastName("Второй").academicGroup(g2).status(StudentStatus.ACTIVE).build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g1, g2));
        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of(
                new LeaderboardService.LeaderboardEntry(s1Id, "ivan", "Группа 1", 50, 2, 100.0, 100.0, 50.0, 87.50, 5, true),
                new LeaderboardService.LeaderboardEntry(s2Id, "petr", "Группа 2", 50, 2, 100.0, 100.0, 100.0, 100.0, 5, true)
        ));
        when(labScoreRepository.findAllByStudentIdIn(List.of(s1Id, s2Id))).thenReturn(Collections.emptyList());

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);

        assertThat(summary.metrics().ctfNorm()).isEqualTo(50);
        assertThat(summary.students()).hasSize(2);
        AdminAnalyticsService.StudentAnalytics sa1 = summary.students().stream().filter(s -> s.id().equals(s1Id)).findFirst().orElseThrow();
        AdminAnalyticsService.StudentAnalytics sa2 = summary.students().stream().filter(s -> s.id().equals(s2Id)).findFirst().orElseThrow();
        assertThat(sa1.ctfCoeff()).isEqualTo(0.50);
        assertThat(sa1.ctfNorm()).isEqualTo(100);
        assertThat(sa2.ctfCoeff()).isEqualTo(1.00);
        assertThat(sa2.ctfNorm()).isEqualTo(50);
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

    @Test
    @DisplayName("StudentTestAnalytics returns startedAt, completedAt, and durationSeconds for COMPLETED, IN_PROGRESS, and NOT_STARTED")
    void testStudentTestAnalyticsDurations() {
        adminAnalyticsService.setQuizQuestionRepository(quizQuestionRepository);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Иван")
                .lastName("Временов")
                .status(StudentStatus.ACTIVE)
                .build();

        UUID testCompletedId = UUID.randomUUID();
        var testCompleted = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testCompletedId).title("Тест 1").status(TestStatus.PUBLISHED).build();
        UUID testInProgressId = UUID.randomUUID();
        var testInProgress = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testInProgressId).title("Тест 2").status(TestStatus.PUBLISHED).build();
        UUID testNotStartedId = UUID.randomUUID();
        var testNotStarted = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testNotStartedId).title("Тест 3").status(TestStatus.PUBLISHED).build();

        QuizAttempt completedAttempt = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testCompletedId)
                .status(QuizAttemptStatus.COMPLETED)
                .score(20.0)
                .startedAt(java.time.Instant.parse("2026-12-08T10:00:00Z"))
                .completedAt(java.time.Instant.parse("2026-12-08T10:15:30Z"))
                .build();
        QuizAttempt inProgressAttempt = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testInProgressId)
                .status(QuizAttemptStatus.IN_PROGRESS)
                .score(0.0)
                .startedAt(java.time.Instant.now().minusSeconds(120))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(testRepository.findAll()).thenReturn(List.of(testCompleted, testInProgress, testNotStarted));
        when(quizQuestionRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of(completedAttempt, inProgressAttempt));

        List<AdminAnalyticsService.StudentTestAnalytics> rows = adminAnalyticsService.getStudentTestAnalytics(null, null);
        assertThat(rows).hasSize(3);

        AdminAnalyticsService.StudentTestAnalytics r1 = rows.stream().filter(r -> r.testId().equals(testCompletedId)).findFirst().orElseThrow();
        assertThat(r1.startedAt()).isEqualTo("2026-12-08T10:00:00Z");
        assertThat(r1.completedAt()).isEqualTo("2026-12-08T10:15:30Z");
        assertThat(r1.durationSeconds()).isEqualTo(930L);

        AdminAnalyticsService.StudentTestAnalytics r2 = rows.stream().filter(r -> r.testId().equals(testInProgressId)).findFirst().orElseThrow();
        assertThat(r2.completedAt()).isEqualTo("-");
        assertThat(r2.durationSeconds()).isGreaterThanOrEqualTo(115L);

        AdminAnalyticsService.StudentTestAnalytics r3 = rows.stream().filter(r -> r.testId().equals(testNotStartedId)).findFirst().orElseThrow();
        assertThat(r3.startedAt()).isEqualTo("-");
        assertThat(r3.completedAt()).isEqualTo("-");
        assertThat(r3.durationSeconds()).isNull();
    }

    @Test
    @DisplayName("StudentTestAnalytics reports PENDING_REVIEW with zero score and computed duration")
    void testStudentTestAnalyticsPendingReview() {
        adminAnalyticsService.setQuizQuestionRepository(quizQuestionRepository);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Ольга")
                .lastName("Проверяева")
                .status(StudentStatus.ACTIVE)
                .build();
        UUID testId = UUID.randomUUID();
        var test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId).title("КТ с текстом").status(TestStatus.PUBLISHED).build();
        QuizAttempt pending = QuizAttempt.builder()
                .studentId(sId)
                .quizId(testId)
                .status(QuizAttemptStatus.PENDING_REVIEW)
                .score(15.0)
                .startedAt(java.time.Instant.parse("2026-12-19T10:00:00Z"))
                .completedAt(java.time.Instant.parse("2026-12-19T10:10:00Z"))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(testRepository.findAll()).thenReturn(List.of(test));
        when(quizQuestionRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAll()).thenReturn(List.of(pending));

        List<AdminAnalyticsService.StudentTestAnalytics> rows = adminAnalyticsService.getStudentTestAnalytics(null, null);
        assertThat(rows).hasSize(1);
        AdminAnalyticsService.StudentTestAnalytics row = rows.get(0);
        assertThat(row.status()).isEqualTo("PENDING_REVIEW");
        assertThat(row.score()).isEqualTo(0);
        assertThat(row.percentage()).isEqualTo(0.0);
        assertThat(row.durationSeconds()).isEqualTo(600L);
    }

    @Test
    @DisplayName("StudentChallengeAnalytics computes duration from student_task_opens, falls back to competition.startDate, and ignores post-solve opens")
    void testStudentChallengeAnalyticsDurationAndCompetitions() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId).firstName("Анна").lastName("Петрова").status(StudentStatus.ACTIVE).build();

        UUID t1Id = UUID.randomUUID();
        CtfTask t1 = new CtfTask();
        t1.setId(t1Id);
        t1.setTitle("Web 1");
        t1.setCategory("WEB");
        t1.setMaxScore(100);

        UUID t2Id = UUID.randomUUID();
        CtfTask t2 = new CtfTask();
        t2.setId(t2Id);
        t2.setTitle("Crypto 1");
        t2.setCategory("CRYPTO");
        t2.setMaxScore(150);

        UUID compId = UUID.randomUUID();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Осенний CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(java.time.Instant.parse("2026-12-08T09:00:00Z"))
                .tasks(new LinkedHashSet<>(Set.of(t1, t2)))
                .build();

        Attempt solve1 = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(t1Id)
                .isCorrect(true)
                .scoreAwarded(100)
                .submittedAt(java.time.Instant.parse("2026-12-08T10:30:00Z"))
                .build();
        Attempt solve2 = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(t2Id)
                .isCorrect(true)
                .scoreAwarded(150)
                .submittedAt(java.time.Instant.parse("2026-12-08T09:45:00Z"))
                .build();

        StudentTaskOpen validOpen = StudentTaskOpen.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(t1Id)
                .firstOpenedAt(java.time.Instant.parse("2026-12-08T10:00:00Z"))
                .build();
        StudentTaskOpen postSolveOpen = StudentTaskOpen.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(t2Id)
                .firstOpenedAt(java.time.Instant.parse("2026-12-08T11:00:00Z"))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(ctfTaskRepository.findAll()).thenReturn(List.of(t1, t2));
        when(attemptRepository.findAll()).thenReturn(List.of(solve1, solve2));
        when(compRepo.findAll()).thenReturn(List.of(comp));
        when(openRepo.findAllByStudentIdIn(List.of(sId))).thenReturn(List.of(validOpen, postSolveOpen));

        List<AdminAnalyticsService.StudentChallengeAnalytics> rows = adminAnalyticsService.getStudentChallengeAnalytics(null, null);
        assertThat(rows).hasSize(2);

        AdminAnalyticsService.StudentChallengeAnalytics r1 = rows.stream().filter(r -> r.challengeId().equals(t1Id)).findFirst().orElseThrow();
        assertThat(r1.competitionIds()).containsExactly(compId);
        assertThat(r1.competitionTitles()).containsExactly("Осенний CTF");
        assertThat(r1.startedAt()).isEqualTo("2026-12-08T10:00:00Z");
        assertThat(r1.solvedAt()).isEqualTo("2026-12-08T10:30:00Z");
        assertThat(r1.durationSeconds()).isEqualTo(1800L);

        // t2 had post-solve open (11:00 > 09:45), so it falls back to competition.startDate (09:00) -> 45 min = 2700s
        AdminAnalyticsService.StudentChallengeAnalytics r2 = rows.stream().filter(r -> r.challengeId().equals(t2Id)).findFirst().orElseThrow();
        assertThat(r2.startedAt()).isEqualTo("2026-12-08T09:00:00Z");
        assertThat(r2.solvedAt()).isEqualTo("2026-12-08T09:45:00Z");
        assertThat(r2.durationSeconds()).isEqualTo(2700L);
    }

    @Test
    @DisplayName("getCtfCompetitionAnalytics scopes to selected competition, excludes RESERVE tasks, computes student and task stats")
    void testGetCtfCompetitionAnalytics() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID s1Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).firstName("Иван").lastName("Иванов").status(StudentStatus.ACTIVE).build();
        UUID s2Id = UUID.randomUUID();
        Student s2 = Student.builder().id(s2Id).firstName("Пётр").lastName("Петров").status(StudentStatus.ACTIVE).build();

        UUID mainTaskId = UUID.randomUUID();
        CtfTask mainTask = new CtfTask();
        mainTask.setId(mainTaskId);
        mainTask.setTitle("Main Task");
        mainTask.setCategory("PWN");
        mainTask.setMaxScore(200);
        mainTask.setPool("MAIN");

        UUID reserveTaskId = UUID.randomUUID();
        CtfTask reserveTask = new CtfTask();
        reserveTask.setId(reserveTaskId);
        reserveTask.setTitle("Reserve Task");
        reserveTask.setCategory("PWN");
        reserveTask.setMaxScore(300);
        reserveTask.setPool("RESERVE");

        UUID compId = UUID.randomUUID();
        Competition comp = Competition.builder()
                .id(compId)
                .title("CTF Финал")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(Set.of(mainTask, reserveTask)))
                .build();

        Attempt s1Wrong = Attempt.builder()
                .id(UUID.randomUUID()).studentId(s1Id).taskId(mainTaskId).isCorrect(false).scoreAwarded(0)
                .submittedAt(java.time.Instant.parse("2026-12-08T10:10:00Z")).build();
        Attempt s1Solve = Attempt.builder()
                .id(UUID.randomUUID()).studentId(s1Id).taskId(mainTaskId).isCorrect(true).scoreAwarded(200)
                .submittedAt(java.time.Instant.parse("2026-12-08T10:20:00Z")).build();
        StudentTaskOpen s1Open = StudentTaskOpen.builder()
                .id(UUID.randomUUID()).studentId(s1Id).taskId(mainTaskId)
                .firstOpenedAt(java.time.Instant.parse("2026-12-08T10:00:00Z")).build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(compRepo.findAll()).thenReturn(List.of(comp));
        when(attemptRepository.findAll()).thenReturn(List.of(s1Wrong, s1Solve));
        when(openRepo.findAllByStudentIdIn(any())).thenReturn(List.of(s1Open));

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse res =
                adminAnalyticsService.getCtfCompetitionAnalytics(compId, null, null);

        assertThat(res.selectedCompetitionId()).isEqualTo(compId);
        assertThat(res.selectedCompetition().totalTasksCount()).isEqualTo(1);
        assertThat(res.selectedCompetition().maxScore()).isEqualTo(200);
        assertThat(res.selectedCompetition().solvedStudentsCount()).isEqualTo(1);

        assertThat(res.students()).hasSize(2);
        AdminAnalyticsService.CtfCompetitionStudentAnalytics first = res.students().get(0);
        assertThat(first.studentId()).isEqualTo(s1Id);
        assertThat(first.status()).isEqualTo("COMPLETED");
        assertThat(first.solvedTasksCount()).isEqualTo(1);
        assertThat(first.scoreAwarded()).isEqualTo(200);
        assertThat(first.percentage()).isEqualTo(100.0);
        assertThat(first.incorrectAttempts()).isEqualTo(1);
        assertThat(first.durationSeconds()).isEqualTo(1200L);
        assertThat(first.tasks()).hasSize(1);

        AdminAnalyticsService.CtfCompetitionStudentAnalytics second = res.students().get(1);
        assertThat(second.studentId()).isEqualTo(s2Id);
        assertThat(second.status()).isEqualTo("NOT_STARTED");
        assertThat(second.durationSeconds()).isNull();

        assertThat(res.tasks()).hasSize(1);
        assertThat(res.tasks().get(0).solvedCount()).isEqualTo(1);
        assertThat(res.tasks().get(0).avgSolveDurationSeconds()).isEqualTo(1200L);
        assertThat(res.tasks().get(0).incorrectAttempts()).isEqualTo(1);
    }

    @Test
    @DisplayName("getCtfCompetitionAnalytics returns TIME_EXPIRED for unfinished participants when competition ended and IN_PROGRESS while active")
    void testGetCtfCompetitionAnalyticsTimeExpiredStatuses() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID sWrongId = UUID.randomUUID();
        Student sWrong = Student.builder().id(sWrongId).firstName("Алексей").lastName("Смирнов").status(StudentStatus.ACTIVE).build();
        UUID sOpenOnlyId = UUID.randomUUID();
        Student sOpenOnly = Student.builder().id(sOpenOnlyId).firstName("Борис").lastName("Кузнецов").status(StudentStatus.ACTIVE).build();
        UUID sPartialId = UUID.randomUUID();
        Student sPartial = Student.builder().id(sPartialId).firstName("Вера").lastName("Соколова").status(StudentStatus.ACTIVE).build();
        UUID sCompletedId = UUID.randomUUID();
        Student sCompleted = Student.builder().id(sCompletedId).firstName("Глеб").lastName("Морозов").status(StudentStatus.ACTIVE).build();
        UUID sNotStartedId = UUID.randomUUID();
        Student sNotStarted = Student.builder().id(sNotStartedId).firstName("Дарья").lastName("Волкова").status(StudentStatus.ACTIVE).build();

        UUID t1Id = UUID.randomUUID();
        CtfTask t1 = new CtfTask();
        t1.setId(t1Id);
        t1.setTitle("Task 1");
        t1.setCategory("WEB");
        t1.setMaxScore(100);
        t1.setPool("MAIN");

        UUID t2Id = UUID.randomUUID();
        CtfTask t2 = new CtfTask();
        t2.setId(t2Id);
        t2.setTitle("Task 2");
        t2.setCategory("CRYPTO");
        t2.setMaxScore(150);
        t2.setPool("MAIN");

        Instant now = Instant.now();

        UUID endedByDateCompId = UUID.randomUUID();
        Competition endedByDateComp = Competition.builder()
                .id(endedByDateCompId)
                .title("Expired Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(now.minus(3, ChronoUnit.HOURS))
                .endDate(now.minus(1, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(t1, t2)))
                .build();

        UUID completedStatusCompId = UUID.randomUUID();
        Competition completedStatusComp = Competition.builder()
                .id(completedStatusCompId)
                .title("Completed Status CTF")
                .status(CompetitionStatus.COMPLETED)
                .startDate(now.minus(5, ChronoUnit.HOURS))
                .endDate(null)
                .tasks(new LinkedHashSet<>(Set.of(t1, t2)))
                .build();

        UUID ongoingCompId = UUID.randomUUID();
        Competition ongoingComp = Competition.builder()
                .id(ongoingCompId)
                .title("Ongoing Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(now.minus(1, ChronoUnit.HOURS))
                .endDate(now.plus(1, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(t1, t2)))
                .build();

        List<Attempt> attempts = List.of(
                Attempt.builder().id(UUID.randomUUID()).studentId(sWrongId).taskId(t1Id).isCorrect(false).scoreAwarded(0)
                        .submittedAt(now.minus(2, ChronoUnit.HOURS)).build(),
                Attempt.builder().id(UUID.randomUUID()).studentId(sPartialId).taskId(t1Id).isCorrect(true).scoreAwarded(100)
                        .submittedAt(now.minus(2, ChronoUnit.HOURS)).build(),
                Attempt.builder().id(UUID.randomUUID()).studentId(sCompletedId).taskId(t1Id).isCorrect(true).scoreAwarded(100)
                        .submittedAt(now.minus(2, ChronoUnit.HOURS)).build(),
                Attempt.builder().id(UUID.randomUUID()).studentId(sCompletedId).taskId(t2Id).isCorrect(true).scoreAwarded(150)
                        .submittedAt(now.minus(90, ChronoUnit.MINUTES)).build()
        );
        List<StudentTaskOpen> opens = List.of(
                StudentTaskOpen.builder().id(UUID.randomUUID()).studentId(sOpenOnlyId).taskId(t1Id)
                        .firstOpenedAt(now.minus(2, ChronoUnit.HOURS)).build()
        );

        when(studentRepository.findAll()).thenReturn(List.of(sWrong, sOpenOnly, sPartial, sCompleted, sNotStarted));
        when(compRepo.findAll()).thenReturn(List.of(endedByDateComp, completedStatusComp, ongoingComp));
        when(attemptRepository.findAll()).thenReturn(attempts);
        when(openRepo.findAllByStudentIdIn(any())).thenReturn(opens);

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse endedRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(endedByDateCompId, null, null);
        Map<UUID, String> endedStatuses = endedRes.students().stream()
                .collect(java.util.stream.Collectors.toMap(
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::studentId,
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::status
                ));
        assertThat(endedStatuses.get(sWrongId)).isEqualTo("TIME_EXPIRED");
        assertThat(endedStatuses.get(sOpenOnlyId)).isEqualTo("TIME_EXPIRED");
        assertThat(endedStatuses.get(sPartialId)).isEqualTo("PARTIAL");
        assertThat(endedStatuses.get(sCompletedId)).isEqualTo("COMPLETED");
        assertThat(endedStatuses.get(sNotStartedId)).isEqualTo("NOT_STARTED");

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse completedStatusRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(completedStatusCompId, null, null);
        Map<UUID, String> completedStatusMap = completedStatusRes.students().stream()
                .collect(java.util.stream.Collectors.toMap(
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::studentId,
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::status
                ));
        assertThat(completedStatusMap.get(sWrongId)).isEqualTo("TIME_EXPIRED");
        assertThat(completedStatusMap.get(sOpenOnlyId)).isEqualTo("TIME_EXPIRED");

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse ongoingRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(ongoingCompId, null, null);
        Map<UUID, String> ongoingStatuses = ongoingRes.students().stream()
                .collect(java.util.stream.Collectors.toMap(
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::studentId,
                        AdminAnalyticsService.CtfCompetitionStudentAnalytics::status
                ));
        assertThat(ongoingStatuses.get(sWrongId)).isEqualTo("IN_PROGRESS");
        assertThat(ongoingStatuses.get(sOpenOnlyId)).isEqualTo("IN_PROGRESS");
    }

    @Test
    @DisplayName("getCtfCompetitionAnalytics isolates attempts between testMode and real competitions sharing a task")
    void testGetCtfCompetitionAnalyticsIsolatesSharedTaskByCompetition() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId).firstName("Иван").lastName("Иванов").status(StudentStatus.ACTIVE).build();

        UUID sharedTaskId = UUID.randomUUID();
        CtfTask sharedTask = new CtfTask();
        sharedTask.setId(sharedTaskId);
        sharedTask.setTitle("Shared Task");
        sharedTask.setCategory("WEB");
        sharedTask.setMaxScore(100);
        sharedTask.setPool("MAIN");

        UUID testCompId = UUID.randomUUID();
        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Test CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .tasks(new LinkedHashSet<>(Set.of(sharedTask)))
                .build();

        UUID realCompId = UUID.randomUUID();
        Competition realComp = Competition.builder()
                .id(realCompId)
                .title("Real CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .tasks(new LinkedHashSet<>(Set.of(sharedTask)))
                .build();

        Attempt testSolve = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(sharedTaskId)
                .competitionId(testCompId)
                .isCorrect(true)
                .scoreAwarded(100)
                .submittedAt(Instant.parse("2026-12-26T10:00:00Z"))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(compRepo.findAll()).thenReturn(List.of(testComp, realComp));
        when(attemptRepository.findAll()).thenReturn(List.of(testSolve));
        when(openRepo.findAllByStudentIdIn(any())).thenReturn(List.of());

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse realRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(realCompId, null, null);
        assertThat(realRes.selectedCompetition().solvedStudentsCount()).isZero();
        assertThat(realRes.students().get(0).status()).isEqualTo("NOT_STARTED");
        assertThat(realRes.students().get(0).solvedTasksCount()).isZero();
        assertThat(realRes.students().get(0).scoreAwarded()).isZero();
        assertThat(realRes.tasks().get(0).solvedCount()).isZero();
        assertThat(realRes.tasks().get(0).firstBloodStudentName()).isEqualTo("-");

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse testRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(testCompId, null, null);
        assertThat(testRes.selectedCompetition().solvedStudentsCount()).isEqualTo(1);
        assertThat(testRes.students().get(0).status()).isEqualTo("COMPLETED");
        assertThat(testRes.students().get(0).solvedTasksCount()).isEqualTo(1);
        assertThat(testRes.students().get(0).scoreAwarded()).isEqualTo(100);
        assertThat(testRes.tasks().get(0).solvedCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("Filters accessible competitions and challenges by student group, excludes RESERVE without attempts, keeps historical attempts")
    void testGroupScopedCompetitionsAndChallenges() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("3-ИАИТ-104").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("3-ИАИТ-112").build();

        UUID sId = UUID.randomUUID();
        Student student = Student.builder()
                .id(sId)
                .firstName("Кирилл")
                .lastName("Ивлев")
                .academicGroup(g1)
                .status(StudentStatus.ACTIVE)
                .build();

        CtfTask taskG1 = new CtfTask();
        taskG1.setId(UUID.randomUUID());
        taskG1.setTitle("REC-001");
        taskG1.setCategory("Recon");
        taskG1.setMaxScore(10);
        taskG1.setPool("MAIN");

        CtfTask taskAll = new CtfTask();
        taskAll.setId(UUID.randomUUID());
        taskAll.setTitle("WEB-011");
        taskAll.setCategory("Web");
        taskAll.setMaxScore(20);
        taskAll.setPool("MAIN");

        CtfTask taskG2Untouched = new CtfTask();
        taskG2Untouched.setId(UUID.randomUUID());
        taskG2Untouched.setTitle("LIN-002");
        taskG2Untouched.setCategory("Linux");
        taskG2Untouched.setMaxScore(5);
        taskG2Untouched.setPool("MAIN");

        CtfTask taskG2Historical = new CtfTask();
        taskG2Historical.setId(UUID.randomUUID());
        taskG2Historical.setTitle("OLD-001");
        taskG2Historical.setCategory("Crypto");
        taskG2Historical.setMaxScore(15);
        taskG2Historical.setPool("MAIN");

        CtfTask taskReserveUntouched = new CtfTask();
        taskReserveUntouched.setId(UUID.randomUUID());
        taskReserveUntouched.setTitle("RES-001");
        taskReserveUntouched.setCategory("Misc");
        taskReserveUntouched.setMaxScore(50);
        taskReserveUntouched.setPool("RESERVE");

        UUID compG1Id = UUID.randomUUID();
        Competition compG1 = Competition.builder()
                .id(compG1Id)
                .title("CTF 3-ИАИТ-104")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(Set.of(g1)))
                .tasks(new LinkedHashSet<>(Set.of(taskG1, taskReserveUntouched)))
                .build();

        UUID compAllId = UUID.randomUUID();
        Competition compAll = Competition.builder()
                .id(compAllId)
                .title("CTF: Тренировочный полигон")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.ALL)
                .tasks(new LinkedHashSet<>(Set.of(taskAll)))
                .build();

        UUID compG2Id = UUID.randomUUID();
        Competition compG2 = Competition.builder()
                .id(compG2Id)
                .title("CTF 3-ИАИТ-112")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(Set.of(g2)))
                .tasks(new LinkedHashSet<>(Set.of(taskG2Untouched, taskG2Historical)))
                .build();

        Attempt historicalAttempt = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(sId)
                .taskId(taskG2Historical.getId())
                .competitionId(compG2Id)
                .isCorrect(false)
                .scoreAwarded(0)
                .submittedAt(Instant.parse("2026-12-10T10:00:00Z"))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g1, g2));
        when(compRepo.findAll()).thenReturn(List.of(compG1, compAll, compG2));
        when(ctfTaskRepository.findAll()).thenReturn(List.of(taskG1, taskAll, taskG2Untouched, taskG2Historical, taskReserveUntouched));
        when(attemptRepository.findAll()).thenReturn(List.of(historicalAttempt));
        when(openRepo.findAllByStudentIdIn(any())).thenReturn(List.of());
        when(leaderboardService.getLeaderboardSnapshot("GLOBAL", null)).thenReturn(List.of());
        when(labScoreRepository.findByStudentId(sId)).thenReturn(Optional.empty());

        AdminAnalyticsService.AnalyticsSummary summary = adminAnalyticsService.getGroupAnalytics(null, null);
        assertThat(summary.students()).hasSize(1);
        assertThat(summary.students().get(0).accessibleCompetitionIds())
                .containsExactlyInAnyOrder(compG1Id, compAllId);

        List<AdminAnalyticsService.StudentChallengeAnalytics> challenges =
                adminAnalyticsService.getStudentChallengeAnalytics(null, null);
        List<String> titles = challenges.stream()
                .map(AdminAnalyticsService.StudentChallengeAnalytics::challengeName)
                .toList();
        assertThat(titles).containsExactlyInAnyOrder("REC-001", "WEB-011", "OLD-001");
        assertThat(titles).doesNotContain("LIN-002", "RES-001");
    }

    @Test
    @DisplayName("getCtfCompetitionAnalytics scopes and prioritizes competitions by group, ignores stale foreign competitionId, and exposes taskCode/audience metadata")
    void testGetCtfCompetitionAnalyticsScopesAndPrioritizesByGroup() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID g104Id = UUID.randomUUID();
        UUID g112Id = UUID.randomUUID();
        AcademicGroup g104 = AcademicGroup.builder().id(g104Id).name("3-ИАИТ-104").build();
        AcademicGroup g112 = AcademicGroup.builder().id(g112Id).name("3-ИАИТ-112").build();

        UUID s104Id = UUID.randomUUID();
        Student s104 = Student.builder()
                .id(s104Id).firstName("Кирилл").lastName("Ивлев").academicGroup(g104).status(StudentStatus.ACTIVE).build();
        UUID s112Id = UUID.randomUUID();
        Student s112 = Student.builder()
                .id(s112Id).firstName("Анна").lastName("Петрова").academicGroup(g112).status(StudentStatus.ACTIVE).build();

        CtfTask task104 = new CtfTask();
        task104.setId(UUID.randomUUID());
        task104.setTaskCode("REC-001");
        task104.setTitle("Recon Warmup");
        task104.setCategory("Recon");
        task104.setMaxScore(50);
        task104.setPool("MAIN");

        CtfTask taskAll = new CtfTask();
        taskAll.setId(UUID.randomUUID());
        taskAll.setTaskCode("WEB-011");
        taskAll.setTitle("Web Sandbox");
        taskAll.setCategory("Web");
        taskAll.setMaxScore(20);
        taskAll.setPool("MAIN");

        CtfTask task112 = new CtfTask();
        task112.setId(UUID.randomUUID());
        task112.setTaskCode("LIN-002");
        task112.setTitle("Linux Only 112");
        task112.setCategory("Linux");
        task112.setMaxScore(30);
        task112.setPool("MAIN");

        UUID comp112Id = UUID.randomUUID();
        Competition comp112 = Competition.builder()
                .id(comp112Id)
                .title("CTF 3-ИАИТ-112")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.parse("2026-12-20T09:00:00Z"))
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(Set.of(g112)))
                .tasks(new LinkedHashSet<>(Set.of(task112)))
                .build();

        UUID compAllId = UUID.randomUUID();
        Competition compAll = Competition.builder()
                .id(compAllId)
                .title("Тренировочный полигон")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.parse("2026-12-19T09:00:00Z"))
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.ALL)
                .tasks(new LinkedHashSet<>(Set.of(taskAll)))
                .build();

        UUID comp104Id = UUID.randomUUID();
        Competition comp104 = Competition.builder()
                .id(comp104Id)
                .title("CTF 3-ИАИТ-104")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.parse("2026-12-18T09:00:00Z"))
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(Set.of(g104)))
                .tasks(new LinkedHashSet<>(Set.of(task104)))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(s104, s112));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g104, g112));
        when(compRepo.findAll()).thenReturn(List.of(comp112, compAll, comp104));
        when(attemptRepository.findAll()).thenReturn(List.of());
        when(openRepo.findAllByStudentIdIn(any())).thenReturn(List.of());

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse res =
                adminAnalyticsService.getCtfCompetitionAnalytics(null, g104Id, null);

        assertThat(res.totalCompetitionsCount()).isEqualTo(3);
        assertThat(res.competitions())
                .extracting(AdminAnalyticsService.CtfCompetitionSummary::id)
                .containsExactly(comp104Id, compAllId);
        assertThat(res.selectedCompetitionId()).isEqualTo(comp104Id);
        assertThat(res.selectedCompetition().visibilityScope()).isEqualTo("TARGETED");
        assertThat(res.selectedCompetition().targetGroupNames()).containsExactly("3-ИАИТ-104");
        assertThat(res.selectedCompetition().totalStudentsCount()).isEqualTo(1);
        assertThat(res.tasks()).hasSize(1);
        assertThat(res.tasks().get(0).taskCode()).isEqualTo("REC-001");

        // Stale competitionId belonging to another group is ignored and falls back to comp104
        AdminAnalyticsService.CtfCompetitionAnalyticsResponse staleRes =
                adminAnalyticsService.getCtfCompetitionAnalytics(comp112Id, g104Id, null);
        assertThat(staleRes.selectedCompetitionId()).isEqualTo(comp104Id);
    }

    @Test
    @DisplayName("getCtfCompetitionAnalytics returns empty payload with totalCompetitionsCount when group has no bound competitions")
    void testGetCtfCompetitionAnalyticsReturnsEmptyWhenGroupHasNoBoundCompetitions() {
        CompetitionRepository compRepo = mock(CompetitionRepository.class);
        StudentTaskOpenRepository openRepo = mock(StudentTaskOpenRepository.class);
        adminAnalyticsService.setCompetitionRepository(compRepo);
        adminAnalyticsService.setStudentTaskOpenRepository(openRepo);

        UUID gOtherId = UUID.randomUUID();
        UUID g999Id = UUID.randomUUID();
        AcademicGroup gOther = AcademicGroup.builder().id(gOtherId).name("3-ИАИТ-104").build();
        AcademicGroup g999 = AcademicGroup.builder().id(g999Id).name("1-БИТ-999").build();

        Competition compOther = Competition.builder()
                .id(UUID.randomUUID())
                .title("CTF 3-ИАИТ-104")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(com.arcx.ctfplatform.common.visibility.VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(Set.of(gOther)))
                .tasks(new LinkedHashSet<>())
                .build();

        when(studentRepository.findAll()).thenReturn(List.of());
        when(academicGroupRepository.findAll()).thenReturn(List.of(gOther, g999));
        when(compRepo.findAll()).thenReturn(List.of(compOther));

        AdminAnalyticsService.CtfCompetitionAnalyticsResponse res =
                adminAnalyticsService.getCtfCompetitionAnalytics(null, g999Id, null);

        assertThat(res.competitions()).isEmpty();
        assertThat(res.selectedCompetitionId()).isNull();
        assertThat(res.selectedCompetition()).isNull();
        assertThat(res.students()).isEmpty();
        assertThat(res.tasks()).isEmpty();
        assertThat(res.totalCompetitionsCount()).isEqualTo(1);
    }
}
