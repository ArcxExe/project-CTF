package com.arcx.ctfplatform.leaderboard.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LeaderboardServiceTest {

    @Mock
    private StudentRepository studentRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LabScoreService labScoreService;
    @Mock
    private GradingService gradingService;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizQuestionRepository quizQuestionRepository;
    @Mock
    private PromoCodeRepository promoCodeRepository;
    @Mock
    private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock
    private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock
    private CompetitionRepository competitionRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;

    private LeaderboardService leaderboardService;

    @BeforeEach
    void setUp() {
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        "admin",
                        null,
                        List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMIN"))
                )
        );
        leaderboardService = new LeaderboardService(
                studentRepository,
                userRepository,
                labScoreService,
                gradingService,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                competitionRepository,
                academicGroupRepository
        );
        leaderboardService.setQuizQuestionRepository(quizQuestionRepository);
        lenient().when(quizQuestionRepository.findAll()).thenReturn(Collections.emptyList());
        lenient().when(competitionRepository.findAll()).thenReturn(Collections.emptyList());
        lenient().when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(Collections.emptyList());
        lenient().when(scoreAdjustmentRepository.findAll()).thenReturn(Collections.emptyList());
    }

    @org.junit.jupiter.api.AfterEach
    void tearDown() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        if (leaderboardService != null) {
            leaderboardService.shutdownSseExecutor();
        }
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Acceptance Criterion 1: B_lab = 110, B_kt = 72, B_ctf = 560 -> L = 76.92%, K = 72.00%, C = 70.00% -> S = 73.96% -> Grade 4")
    void testCriterion1CourseFormula() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        // CTF score: 28 (out of default norm 40 -> 70.00%)
        UUID taskId = UUID.randomUUID();
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .taskId(taskId)
                .isCorrect(true)
                .scoreAwarded(28)
                .submittedAt(Instant.now())
                .build();
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));

        // Control points: 3 KT quizzes totalling 72 points (e.g. 25 + 25 + 22)
        UUID kt1Id = UUID.randomUUID();
        UUID kt2Id = UUID.randomUUID();
        UUID kt3Id = UUID.randomUUID();
        Test kt1 = Test.builder().id(kt1Id).title("КТ-1").type(TestType.CONTROL_POINT).build();
        Test kt2 = Test.builder().id(kt2Id).title("КТ-2").type(TestType.CONTROL_POINT).build();
        Test kt3 = Test.builder().id(kt3Id).title("КТ-3").type(TestType.CONTROL_POINT).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1, kt2, kt3));

        QuizAttempt qa1 = QuizAttempt.builder().studentId(studentId).quizId(kt1Id).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa2 = QuizAttempt.builder().studentId(studentId).quizId(kt2Id).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa3 = QuizAttempt.builder().studentId(studentId).quizId(kt3Id).status(QuizAttemptStatus.COMPLETED).score(22).build();
        when(quizAttemptRepository.findAll()).thenReturn(List.of(qa1, qa2, qa3));

        // Lab score: 110, eligible = true
        when(labScoreService.getFinalLabScore(studentId)).thenReturn(110.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(73.96, 76.92, 72.00)).thenReturn(4);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        assertThat(entry.ctfScore()).isEqualTo(28);
        assertThat(entry.lPercent()).isEqualTo(76.92);
        assertThat(entry.kPercent()).isEqualTo(72.00);
        assertThat(entry.cPercent()).isEqualTo(70.00);
        assertThat(entry.sScore()).isEqualTo(73.96);
        assertThat(entry.recommendedGrade()).isEqualTo(4);
        assertThat(entry.isEligible()).isTrue();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Acceptance Criterion 2: B_ctf = 950 -> ctfScore = 950, cPercent = 100.00% (capped at 100)")
    void testCriterion2CtfCap() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .taskId(UUID.randomUUID())
                .isCorrect(true)
                .scoreAwarded(950)
                .submittedAt(Instant.now())
                .build();
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        assertThat(entry.ctfScore()).isEqualTo(950);
        assertThat(entry.cPercent()).isEqualTo(100.00);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Acceptance Criterion 4: Student with 7 out of 8 labs closed has isEligible = false and recommendedGrade = null")
    void testCriterion4IneligibleStudentGradeNull() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        // High CTF and KT scores
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .taskId(UUID.randomUUID())
                .isCorrect(true)
                .scoreAwarded(800)
                .submittedAt(Instant.now())
                .build();
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());

        // 7 of 8 labs passed
        when(labScoreService.getFinalLabScore(studentId)).thenReturn(100.0);
        when(labScoreService.isEligible(studentId)).thenReturn(false);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        assertThat(entry.isEligible()).isFalse();
        assertThat(entry.recommendedGrade()).isNull();
        verify(gradingService, never()).calculateGrade(anyDouble(), anyDouble(), anyDouble());
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Acceptance Criterion 5: Independence from group - adding new leader does not alter other students' scores")
    void testCriterion5IndependenceFromGroup() {
        UUID s1Id = UUID.randomUUID();
        UUID s1UserId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(s1UserId).studentCode("S1").build();
        User u1 = User.builder().id(s1UserId).username("s1").build();

        UUID s2Id = UUID.randomUUID();
        UUID s2UserId = UUID.randomUUID();
        Student s2 = Student.builder().id(s2Id).userId(s2UserId).studentCode("S2").build();
        User u2 = User.builder().id(s2UserId).username("s2").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        // s1 has 20 points (20 / 40 = 50.00%), s2 has 10,000 points (huge score difference)
        Attempt a1 = Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(20).build();
        Attempt a2 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(10000).build();
        when(attemptRepository.findAll()).thenReturn(List.of(a1, a2));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());

        when(labScoreService.getFinalLabScore(s1Id)).thenReturn(110.0);
        when(labScoreService.isEligible(s1Id)).thenReturn(true);

        when(labScoreService.getFinalLabScore(s2Id)).thenReturn(143.0);
        when(labScoreService.isEligible(s2Id)).thenReturn(true);

        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(3);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(2);
        LeaderboardService.LeaderboardEntry s1Entry = leaderboard.stream().filter(e -> e.studentId().equals(s1Id)).findFirst().orElseThrow();

        // 20 / 40 * 100 = 50.00% regardless of s2's 10,000 points!
        assertThat(s1Entry.cPercent()).isEqualTo(50.00);
        assertThat(s1Entry.lPercent()).isEqualTo(76.92);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Tests separation: lecture quizzes excluded, control points use actual points without 25-point cap")
    void testLectureQuizzesExcludedFromKtAndCtf() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());

        // 1 Control point with max 40 points (student earned 30 -> 75.00%, no 25-point cap)
        UUID ktId = UUID.randomUUID();
        Test kt = Test.builder().id(ktId).title("КТ-1").type(TestType.CONTROL_POINT).ktNumber(1).status(TestStatus.PUBLISHED).build();
        QuizQuestion ktQ = QuizQuestion.builder().id(UUID.randomUUID()).testId(ktId).points(40).ordering(1).build();

        // 1 Lecture quiz (score 50, should be completely ignored)
        UUID lecId = UUID.randomUUID();
        Test lec = Test.builder().id(lecId).title("Входной тест к лекции 1").type(TestType.LECTURE).status(TestStatus.PUBLISHED).build();

        when(testRepository.findAll()).thenReturn(List.of(kt, lec));
        when(quizQuestionRepository.findAll()).thenReturn(List.of(ktQ));

        QuizAttempt qaKt = QuizAttempt.builder().studentId(studentId).quizId(ktId).status(QuizAttemptStatus.COMPLETED).score(30).build();
        QuizAttempt qaLec = QuizAttempt.builder().studentId(studentId).quizId(lecId).status(QuizAttemptStatus.COMPLETED).score(50).build();
        when(quizAttemptRepository.findAll()).thenReturn(List.of(qaKt, qaLec));

        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        // CTF score should be 0 (no quiz points added!)
        assertThat(entry.ctfScore()).isEqualTo(0);
        // K percent: 30 / 40 * 100 = 75.00%
        assertThat(entry.kPercent()).isEqualTo(75.00);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Arbitrary KT point scale (e.g. 750 out of 1000) calculates K% from actual max question points")
    void testArbitraryKtPointScale() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());

        UUID ktId = UUID.randomUUID();
        Test kt = Test.builder().id(ktId).title("КТ 1").type(TestType.CONTROL_POINT).ktNumber(1).status(TestStatus.PUBLISHED).build();
        QuizQuestion q1 = QuizQuestion.builder().id(UUID.randomUUID()).testId(ktId).points(600).ordering(1).build();
        QuizQuestion q2 = QuizQuestion.builder().id(UUID.randomUUID()).testId(ktId).points(400).ordering(2).build();

        when(testRepository.findAll()).thenReturn(List.of(kt));
        when(quizQuestionRepository.findAll()).thenReturn(List.of(q1, q2));
        when(quizAttemptRepository.findAll()).thenReturn(List.of(
                QuizAttempt.builder().studentId(studentId).quizId(ktId).status(QuizAttemptStatus.COMPLETED).score(750).build()
        ));
        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        assertThat(leaderboard.get(0).kPercent()).isEqualTo(75.00);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Sorting: ordered by CTF score descending, tie-broken by earliest transaction time")
    void testSortingAndTieBreaking() {
        UUID s1Id = UUID.randomUUID();
        UUID s1UserId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(s1UserId).studentCode("S1").build();
        User u1 = User.builder().id(s1UserId).username("alice").build();

        UUID s2Id = UUID.randomUUID();
        UUID s2UserId = UUID.randomUUID();
        Student s2 = Student.builder().id(s2Id).userId(s2UserId).studentCode("S2").build();
        User u2 = User.builder().id(s2UserId).username("bob").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        // Both have 500 CTF points, but Alice solved at 10:00, Bob solved at 11:00
        Instant tAlice = Instant.parse("2026-10-14T10:00:00Z");
        Instant tBob = Instant.parse("2026-10-14T11:00:00Z");

        Attempt a1 = Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(500).submittedAt(tAlice).build();
        Attempt a2 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(500).submittedAt(tBob).build();
        when(attemptRepository.findAll()).thenReturn(List.of(a1, a2));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getFinalLabScore(any())).thenReturn(0.0);
        when(labScoreService.isEligible(any())).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(2);
        // Alice should be first because she solved earlier
        assertThat(leaderboard.get(0).studentId()).isEqualTo(s1Id);
        assertThat(leaderboard.get(1).studentId()).isEqualTo(s2Id);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Regulation 11.7: Equal CTF score and equal timestamp tie-broken by fewer wrong attempts")
    void testSortingTieBrokenByWrongAttempts() {
        UUID s1Id = UUID.randomUUID();
        UUID s1UserId = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(s1UserId).studentCode("S1").build();
        User u1 = User.builder().id(s1UserId).username("alice").build();

        UUID s2Id = UUID.randomUUID();
        UUID s2UserId = UUID.randomUUID();
        Student s2 = Student.builder().id(s2Id).userId(s2UserId).studentCode("S2").build();
        User u2 = User.builder().id(s2UserId).username("bob").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        Instant sameTime = Instant.parse("2026-10-14T10:00:00Z");

        // Alice: 1 correct (500 pts), 1 incorrect attempt
        Attempt a1Correct = Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(500).submittedAt(sameTime).build();
        Attempt a1Wrong = Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(false).submittedAt(sameTime.minusSeconds(100)).build();

        // Bob: 1 correct (500 pts), 3 incorrect attempts
        Attempt a2Correct = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(500).submittedAt(sameTime).build();
        Attempt a2Wrong1 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(false).submittedAt(sameTime.minusSeconds(200)).build();
        Attempt a2Wrong2 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(false).submittedAt(sameTime.minusSeconds(150)).build();
        Attempt a2Wrong3 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(false).submittedAt(sameTime.minusSeconds(100)).build();

        when(attemptRepository.findAll()).thenReturn(List.of(a1Correct, a1Wrong, a2Correct, a2Wrong1, a2Wrong2, a2Wrong3));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getFinalLabScore(any())).thenReturn(0.0);
        when(labScoreService.isEligible(any())).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(2);
        // Alice should be first because she has 1 wrong attempt vs Bob's 3
        assertThat(leaderboard.get(0).studentId()).isEqualTo(s1Id);
        assertThat(leaderboard.get(1).studentId()).isEqualTo(s2Id);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Regulation 5.4: Fractional KT scores (e.g. 17.5 for reserve attempt) are supported and properly summed")
    void testFractionalKtScore() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());

        UUID kt1Id = UUID.randomUUID();
        UUID kt2Id = UUID.randomUUID();
        Test kt1 = Test.builder().id(kt1Id).title("КТ-1").type(TestType.CONTROL_POINT).build();
        Test kt2 = Test.builder().id(kt2Id).title("КТ-2").type(TestType.CONTROL_POINT).build();
        when(testRepository.findAll()).thenReturn(List.of(kt1, kt2));

        // KT1 has full 25.0, KT2 has reserve attempt 17.5
        QuizAttempt qa1 = QuizAttempt.builder().studentId(studentId).quizId(kt1Id).status(QuizAttemptStatus.COMPLETED).score(25.0).build();
        QuizAttempt qa2 = QuizAttempt.builder().studentId(studentId).quizId(kt2Id).status(QuizAttemptStatus.COMPLETED).score(17.5).build();
        when(quizAttemptRepository.findAll()).thenReturn(List.of(qa1, qa2));

        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        // 25.0 + 17.5 = 42.50%
        assertThat(entry.kPercent()).isEqualTo(42.50);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Requirement 3.1: LeaderboardEntry record has only the 12 specified components (including fullName) and no obsolete getters")
    void testRecordFieldsStrictCompliance() {
        var components = LeaderboardService.LeaderboardEntry.class.getRecordComponents();
        var componentNames = java.util.Arrays.stream(components).map(java.lang.reflect.RecordComponent::getName).toList();
        assertThat(componentNames).containsExactly(
                "studentId",
                "username",
                "groupName",
                "ctfScore",
                "solvedCount",
                "lPercent",
                "kPercent",
                "cPercent",
                "sScore",
                "recommendedGrade",
                "isEligible",
                "fullName"
        );

        // Verify obsolete methods do NOT exist
        var methodNames = java.util.Arrays.stream(LeaderboardService.LeaderboardEntry.class.getDeclaredMethods())
                .map(java.lang.reflect.Method::getName)
                .toList();
        assertThat(methodNames).doesNotContain("score", "v1", "v2", "sCoefficient");
    }

    @org.junit.jupiter.api.Test
    @DisplayName("CTF score with large negative adjustment is clamped to zero")
    void testNegativeAdjustmentClampedAtZero() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        // 100 raw points
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .taskId(UUID.randomUUID())
                .isCorrect(true)
                .scoreAwarded(100)
                .build();
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));

        // Penalty adjustment of -500 points
        com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment adj = com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment.builder()
                .studentId(studentId)
                .points(-500)
                .build();
        when(scoreAdjustmentRepository.findAll()).thenReturn(List.of(adj));

        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry entry = leaderboard.get(0);
        assertThat(entry.ctfScore()).isEqualTo(0);
        assertThat(entry.cPercent()).isEqualTo(0.00);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("End-to-end integration: real GradingService calculation without mocks for Criteria 1 and 3")
    void testRealGradingServiceIntegration() {
        GradingService realGradingService = new GradingService(null);
        LeaderboardService serviceWithRealGrading = new LeaderboardService(
                studentRepository,
                userRepository,
                labScoreService,
                realGradingService,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeRepository,
                promoCodeClaimRepository,
                scoreAdjustmentRepository,
                competitionRepository,
                academicGroupRepository
        );

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();

        Student s1 = Student.builder().id(s1Id).userId(u1Id).studentCode("S1").build();
        Student s2 = Student.builder().id(s2Id).userId(u2Id).studentCode("S2").build();
        User u1 = User.builder().id(u1Id).username("s1").build();
        User u2 = User.builder().id(u2Id).username("s2").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        Attempt a1 = Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(28).build();
        Attempt a2 = Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(40).build();
        when(attemptRepository.findAll()).thenReturn(List.of(a1, a2));

        // Control points
        UUID kt1 = UUID.randomUUID();
        UUID kt2 = UUID.randomUUID();
        Test t1 = Test.builder().id(kt1).title("КТ-1").type(TestType.CONTROL_POINT).build();
        Test t2 = Test.builder().id(kt2).title("КТ-2").type(TestType.CONTROL_POINT).build();

        UUID kt3 = UUID.randomUUID();
        Test t3 = Test.builder().id(kt3).title("КТ-3").type(TestType.CONTROL_POINT).build();

        QuizAttempt qa11 = QuizAttempt.builder().studentId(s1Id).quizId(kt1).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa12 = QuizAttempt.builder().studentId(s1Id).quizId(kt2).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa13 = QuizAttempt.builder().studentId(s1Id).quizId(kt3).status(QuizAttemptStatus.COMPLETED).score(22).build();

        UUID kt4 = UUID.randomUUID();
        Test t4 = Test.builder().id(kt4).title("КТ-4").type(TestType.CONTROL_POINT).build();
        when(testRepository.findAll()).thenReturn(List.of(t1, t2, t3, t4));

        QuizAttempt qa21 = QuizAttempt.builder().studentId(s2Id).quizId(kt1).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa22 = QuizAttempt.builder().studentId(s2Id).quizId(kt2).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa23 = QuizAttempt.builder().studentId(s2Id).quizId(kt3).status(QuizAttemptStatus.COMPLETED).score(25).build();
        QuizAttempt qa24 = QuizAttempt.builder().studentId(s2Id).quizId(kt4).status(QuizAttemptStatus.COMPLETED).score(5).build();

        when(quizAttemptRepository.findAll()).thenReturn(List.of(qa11, qa12, qa13, qa21, qa22, qa23, qa24));

        when(labScoreService.getFinalLabScore(s1Id)).thenReturn(110.0);
        when(labScoreService.isEligible(s1Id)).thenReturn(true);

        when(labScoreService.getFinalLabScore(s2Id)).thenReturn(114.4); // 114.4 / 143 * 100 = 80.00%
        when(labScoreService.isEligible(s2Id)).thenReturn(true);

        List<LeaderboardService.LeaderboardEntry> leaderboard = serviceWithRealGrading.getLeaderboardSnapshot(null, null);

        LeaderboardService.LeaderboardEntry e1 = leaderboard.stream().filter(e -> e.studentId().equals(s1Id)).findFirst().orElseThrow();
        assertThat(e1.sScore()).isEqualTo(73.96);
        assertThat(e1.recommendedGrade()).isEqualTo(4);

        LeaderboardService.LeaderboardEntry e2 = leaderboard.stream().filter(e -> e.studentId().equals(s2Id)).findFirst().orElseThrow();
        assertThat(e2.lPercent()).isEqualTo(80.00);
        assertThat(e2.kPercent()).isEqualTo(80.00);
        assertThat(e2.cPercent()).isEqualTo(100.00);
        assertThat(e2.sScore()).isEqualTo(85.00);
        assertThat(e2.recommendedGrade()).isEqualTo(5);
        serviceWithRealGrading.shutdownSseExecutor();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("OUT_OF_RATING students are excluded for non-admins and DISQUALIFIED students have zeroed scores (grade 2 for admin, masked for other students)")
    void testOutOfRatingAndDisqualifiedSemantics() {
        UUID outId = UUID.randomUUID();
        UUID disqId = UUID.randomUUID();
        UUID uOutId = UUID.randomUUID();
        UUID uDisqId = UUID.randomUUID();

        Student outStudent = Student.builder()
                .id(outId)
                .userId(uOutId)
                .studentCode("S-OUT")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.OUT_OF_RATING)
                .build();
        Student disqStudent = Student.builder()
                .id(disqId)
                .userId(uDisqId)
                .studentCode("S-DISQ")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.DISQUALIFIED)
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(outStudent, disqStudent));
        when(userRepository.findAll()).thenReturn(List.of(
                User.builder().id(uOutId).username("out_user").build(),
                User.builder().id(uDisqId).username("disq_user").build()
        ));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(disqId).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(500).build()
        ));
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());

        // Non-admin viewer: OUT_OF_RATING excluded, DISQUALIFIED academic fields masked (#107)
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        List<LeaderboardService.LeaderboardEntry> publicLeaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(publicLeaderboard).hasSize(1);
        LeaderboardService.LeaderboardEntry publicDisqEntry = publicLeaderboard.get(0);
        assertThat(publicDisqEntry.studentId()).isNull();
        assertThat(publicDisqEntry.username()).isEqualTo("disq_user");
        assertThat(publicDisqEntry.ctfScore()).isZero();
        assertThat(publicDisqEntry.solvedCount()).isZero();
        assertThat(publicDisqEntry.sScore()).isZero();
        assertThat(publicDisqEntry.recommendedGrade()).isNull();
        assertThat(publicDisqEntry.isEligible()).isFalse();

        // Admin viewer: sees both entries and DISQUALIFIED grade = 2
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        "admin",
                        null,
                        List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMIN"))
                )
        );
        List<LeaderboardService.LeaderboardEntry> adminLeaderboard = leaderboardService.getLeaderboardSnapshot(null, null);
        LeaderboardService.LeaderboardEntry adminDisqEntry = adminLeaderboard.stream()
                .filter(e -> disqId.equals(e.studentId()))
                .findFirst()
                .orElseThrow();
        assertThat(adminDisqEntry.recommendedGrade()).isEqualTo(2);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("DOUBLE_COEFF with value <= 0 defaults to 2 and activeComp.isSumTestPoints() adds test points")
    void testDoubleCoeffDefaultAndSumTestPoints() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).userId(userId).studentCode("S1").build();
        User user = User.builder().id(userId).username("student1").build();

        UUID compId = UUID.randomUUID();
        com.arcx.ctfplatform.competitions.entity.Competition activeComp =
                com.arcx.ctfplatform.competitions.entity.Competition.builder()
                        .id(compId)
                        .status(com.arcx.ctfplatform.competitions.entity.CompetitionStatus.ACTIVE)
                        .sumTestPoints(true)
                        .build();
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));

        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        Attempt attempt = Attempt.builder().studentId(studentId).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(100).build();
        when(attemptRepository.findAll()).thenReturn(List.of(attempt));

        UUID testId = UUID.randomUUID();
        Test test = Test.builder().id(testId).competitionId(compId).type(TestType.LECTURE).build();
        when(testRepository.findAll()).thenReturn(List.of(test));
        QuizAttempt qa = QuizAttempt.builder().studentId(studentId).quizId(testId).status(QuizAttemptStatus.COMPLETED).score(50).build();
        when(quizAttemptRepository.findAll()).thenReturn(List.of(qa));

        com.arcx.ctfplatform.modifiers.entity.PromoCode promo = com.arcx.ctfplatform.modifiers.entity.PromoCode.builder()
                .id(UUID.randomUUID())
                .code("DOUBLE")
                .modifierType(com.arcx.ctfplatform.modifiers.entity.PromoModifierType.DOUBLE_COEFF)
                .value(java.math.BigDecimal.ZERO)
                .build();
        com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim claim = com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .promoCode(promo)
                .build();
        when(promoCodeClaimRepository.findAllWithPromoCode()).thenReturn(List.of(claim));

        when(labScoreService.getFinalLabScore(studentId)).thenReturn(0.0);
        when(labScoreService.isEligible(studentId)).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        // (100 task + 50 quiz) * 2 (default DOUBLE_COEFF) = 300
        assertThat(leaderboard.get(0).ctfScore()).isEqualTo(300);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Issue #53: Never leaks studentCode in username, and hides unlinked/BLOCKED/PENDING profiles from non-admins")
    void unlinkedAndBlockedProfilesHiddenFromStudentsAndStudentCodeNeverLeaked() {
        UUID unlinkedNamedId = UUID.randomUUID();
        UUID unlinkedBlankId = UUID.randomUUID();
        UUID blockedId = UUID.randomUUID();
        UUID pendingId = UUID.randomUUID();
        UUID activeId = UUID.randomUUID();
        UUID blockedUserId = UUID.randomUUID();
        UUID pendingUserId = UUID.randomUUID();
        UUID activeUserId = UUID.randomUUID();

        Student sUnlinkedNamed = Student.builder()
                .id(unlinkedNamedId).userId(null).firstName("Иван").lastName("Иванов").studentCode("SECRET-CODE-1").build();
        Student sUnlinkedBlank = Student.builder()
                .id(unlinkedBlankId).userId(null).firstName("").lastName("").studentCode("SECRET-CODE-2").build();
        Student sBlocked = Student.builder()
                .id(blockedId).userId(blockedUserId).studentCode("SECRET-CODE-3")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.BLOCKED).build();
        Student sPending = Student.builder()
                .id(pendingId).userId(pendingUserId).studentCode("SECRET-CODE-4")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.PENDING_BINDING_VERIFICATION).build();
        Student sActive = Student.builder()
                .id(activeId).userId(activeUserId).firstName("Пётр").lastName("Петров").studentCode("SECRET-CODE-5")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.ACTIVE).build();

        User uBlocked = User.builder().id(blockedUserId).username("blocked_handle")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();
        User uPending = User.builder().id(pendingUserId).username("pending_handle")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();
        User uActive = User.builder().id(activeUserId).username("active_handle")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();

        when(studentRepository.findAll()).thenReturn(List.of(sUnlinkedNamed, sUnlinkedBlank, sBlocked, sPending, sActive));
        when(userRepository.findAll()).thenReturn(List.of(uBlocked, uPending, uActive));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        lenient().when(labScoreService.getFinalLabScore(any())).thenReturn(0.0);
        lenient().when(labScoreService.isEligible(any())).thenReturn(false);

        // 1. Admin view: sees fullName for unlinked named student, generic placeholder for nameless, NEVER studentCode
        List<LeaderboardService.LeaderboardEntry> adminView = leaderboardService.getLeaderboardSnapshot(null, null);
        assertThat(adminView).extracting(LeaderboardService.LeaderboardEntry::username)
                .contains("Иванов Иван", "Непривязанный студент", "active_handle")
                .doesNotContain("SECRET-CODE-1", "SECRET-CODE-2", "SECRET-CODE-3", "SECRET-CODE-4", "SECRET-CODE-5");

        // 2. Student view: unlinked, BLOCKED, and PENDING_BINDING_VERIFICATION are all hidden
        when(studentRepository.findByUserId(activeUserId)).thenReturn(Optional.of(sActive));
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        uActive, null, uActive.getAuthorities()
                )
        );
        List<LeaderboardService.LeaderboardEntry> studentView = leaderboardService.getLeaderboardSnapshot(null, null);
        assertThat(studentView).extracting(LeaderboardService.LeaderboardEntry::username)
                .containsExactly("active_handle");
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Issue #107: Student viewer sees own academic metrics but classmates' academic fields and studentId are masked")
    void studentViewerCannotSeeClassmatesAcademicFields() {
        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();

        Student s1 = Student.builder().id(s1Id).userId(u1Id).studentCode("S1").build();
        Student s2 = Student.builder().id(s2Id).userId(u2Id).studentCode("S2").build();
        User u1 = User.builder().id(u1Id).username("me_student")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();
        User u2 = User.builder().id(u2Id).username("other_student")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(studentRepository.findByUserId(u1Id)).thenReturn(Optional.of(s1));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(20).build(),
                Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(30).build()
        ));
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(anyList())).thenReturn(Map.of(
                s1Id, new LabScoreService.StudentLabSummary(143.0, true),
                s2Id, new LabScoreService.StudentLabSummary(143.0, true)
        ));
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.of(Collections.emptyList()));
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble(), isNull(), anyList())).thenReturn(5);

        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        u1, null, u1.getAuthorities()
                )
        );

        List<LeaderboardService.LeaderboardEntry> view = leaderboardService.getLeaderboardSnapshot(null, null);
        assertThat(view).hasSize(2);

        LeaderboardService.LeaderboardEntry otherRow = view.stream()
                .filter(e -> "other_student".equals(e.username()))
                .findFirst().orElseThrow();
        assertThat(otherRow.studentId()).isNull();
        assertThat(otherRow.ctfScore()).isEqualTo(30);
        assertThat(otherRow.solvedCount()).isEqualTo(1);
        assertThat(otherRow.cPercent()).isEqualTo(75.0);
        assertThat(otherRow.lPercent()).isZero();
        assertThat(otherRow.kPercent()).isZero();
        assertThat(otherRow.sScore()).isZero();
        assertThat(otherRow.recommendedGrade()).isNull();
        assertThat(otherRow.isEligible()).isFalse();

        LeaderboardService.LeaderboardEntry ownRow = view.stream()
                .filter(e -> "me_student".equals(e.username()))
                .findFirst().orElseThrow();
        assertThat(ownRow.studentId()).isEqualTo(s1Id);
        assertThat(ownRow.lPercent()).isEqualTo(100.0);
        assertThat(ownRow.isEligible()).isTrue();
        assertThat(ownRow.recommendedGrade()).isEqualTo(5);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Issue #24: Batch lab summaries and preloaded scales avoid per-student N+1 calls")
    void batchLabSummariesAndScalesAvoidPerStudentQueries() {
        UUID s1Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(u1Id).studentCode("S1").build();
        User u1 = User.builder().id(u1Id).username("user1").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1));
        when(userRepository.findAll()).thenReturn(List.of(u1));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(List.of(s1Id)))
                .thenReturn(Map.of(s1Id, new LabScoreService.StudentLabSummary(110.0, true)));
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.of(Collections.emptyList()));
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble(), isNull(), anyList())).thenReturn(4);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);

        assertThat(leaderboard).hasSize(1);
        assertThat(leaderboard.get(0).lPercent()).isEqualTo(76.92);
        assertThat(leaderboard.get(0).recommendedGrade()).isEqualTo(4);
        verify(labScoreService, never()).getFinalLabScore(any());
        verify(labScoreService, never()).isEligible(any());
        verify(gradingService, never()).calculateGrade(anyDouble(), anyDouble(), anyDouble());
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Issue #24 & #56: subscribeEvents does zero DB queries, repeated subscribe reuses cached ProjectionContext, and broadcast refreshes once")
    void subscribeEventsZeroQueriesAndBroadcastComputesOnce() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        org.springframework.web.servlet.mvc.method.annotation.SseEmitter eventsEmitter = leaderboardService.subscribeEvents();
        assertThat(eventsEmitter).isNotNull();
        verifyNoInteractions(studentRepository, attemptRepository, quizAttemptRepository, testRepository);

        when(studentRepository.findAll()).thenReturn(Collections.emptyList());
        when(userRepository.findAll()).thenReturn(Collections.emptyList());
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());

        leaderboardService.subscribe(null, null);
        leaderboardService.subscribe(null, null);
        // Second subscribe within TTL reuses cached ProjectionContext -> only 1 findAll() across both subscribes!
        verify(studentRepository, times(1)).findAll();
        clearInvocations(studentRepository);

        leaderboardService.executeBroadcastSync();

        verify(studentRepository, times(1)).findAll();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Issue #56: Enforces per-user SSE subscription cap and evicts blocked or expired subscribers on broadcast/heartbeat")
    void enforcesPerUserSseLimitAndEvictsBlockedOrExpiredSubscribers() {
        UUID u1Id = UUID.randomUUID();
        UUID s1Id = UUID.randomUUID();
        User activeUser = User.builder()
                .id(u1Id)
                .username("student_sse")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT)
                .status(com.arcx.ctfplatform.users.entity.UserStatus.ACTIVE)
                .build();
        Student activeStudent = Student.builder()
                .id(s1Id)
                .userId(u1Id)
                .studentCode("S-SSE")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(u1Id)).thenReturn(Optional.of(activeStudent));
        when(studentRepository.findAll()).thenReturn(List.of(activeStudent));
        when(userRepository.findAll()).thenReturn(List.of(activeUser));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(anyList()))
                .thenReturn(Map.of(s1Id, new LabScoreService.StudentLabSummary(0.0, false)));

        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        activeUser, null, activeUser.getAuthorities()
                )
        );

        // Open 5 subscriptions for the same user -> capped at MAX_SUBSCRIPTIONS_PER_USER (3)
        for (int i = 0; i < 5; i++) {
            leaderboardService.subscribe(null, null, Instant.now().plusSeconds(600));
        }
        assertThat(leaderboardService.getActiveSubscriberCount()).isEqualTo(LeaderboardService.MAX_SUBSCRIPTIONS_PER_USER);

        // Now block the student -> executeBroadcastSync immediately evicts all 3 subscriptions of that student
        Student blockedStudent = Student.builder()
                .id(s1Id)
                .userId(u1Id)
                .studentCode("S-SSE")
                .status(com.arcx.ctfplatform.academic.entity.StudentStatus.BLOCKED)
                .build();
        when(studentRepository.findAll()).thenReturn(List.of(blockedStudent));

        leaderboardService.executeBroadcastSync();
        assertThat(leaderboardService.getActiveSubscriberCount()).isZero();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Leaderboard uses per-group ctfNorm and falls back to 40 for students without group")
    void testPerGroupCtfNormAndFallback() {
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("ГР-50").ctfNorm(50).build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("ГР-100").ctfNorm(100).build();

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID s3Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();
        UUID u3Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(u1Id).academicGroup(g1).studentCode("S-50").build();
        Student s2 = Student.builder().id(s2Id).userId(u2Id).academicGroup(g2).studentCode("S-100").build();
        Student s3 = Student.builder().id(s3Id).userId(u3Id).studentCode("S-NONE").build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2, s3));
        when(userRepository.findAll()).thenReturn(List.of(
                User.builder().id(u1Id).username("u50").build(),
                User.builder().id(u2Id).username("u100").build(),
                User.builder().id(u3Id).username("unone").build()
        ));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g1, g2));
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(50).build(),
                Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(50).build(),
                Attempt.builder().studentId(s3Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(20).build()
        ));
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getFinalLabScore(any())).thenReturn(0.0);
        when(labScoreService.isEligible(any())).thenReturn(true);
        when(gradingService.calculateGrade(anyDouble(), anyDouble(), anyDouble())).thenReturn(2);

        List<LeaderboardService.LeaderboardEntry> leaderboard = leaderboardService.getLeaderboardSnapshot(null, null);
        Map<String, LeaderboardService.LeaderboardEntry> byUser = leaderboard.stream()
                .collect(java.util.stream.Collectors.toMap(LeaderboardService.LeaderboardEntry::username, e -> e));

        assertThat(byUser.get("u50").cPercent()).isEqualTo(100.00);
        assertThat(byUser.get("u50").sScore()).isEqualTo(25.00);
        assertThat(byUser.get("u100").cPercent()).isEqualTo(50.00);
        assertThat(byUser.get("u100").sScore()).isEqualTo(12.50);
        assertThat(byUser.get("unone").cPercent()).isEqualTo(50.00);
        assertThat(byUser.get("unone").sScore()).isEqualTo(12.50);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Per-competition scoreboard shows both target groups for that CTF (including COMPLETED) and summary sums accessible CTFs")
    void testPerCompetitionScoreboardAndSummarySumming() {
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        UUID g3Id = UUID.randomUUID();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("ГР-1").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("ГР-2").build();
        AcademicGroup g3 = AcademicGroup.builder().id(g3Id).name("ГР-3").build();

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID s3Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();
        UUID u3Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(u1Id).academicGroup(g1).studentCode("S1").build();
        Student s2 = Student.builder().id(s2Id).userId(u2Id).academicGroup(g2).studentCode("S2").build();
        Student s3 = Student.builder().id(s3Id).userId(u3Id).academicGroup(g3).studentCode("S3").build();
        User u1 = User.builder().id(u1Id).username("u1").build();
        User u2 = User.builder().id(u2Id).username("u2").build();
        User u3 = User.builder().id(u3Id).username("u3").build();

        UUID compG12Id = UUID.randomUUID();
        UUID compG1OnlyId = UUID.randomUUID();
        Competition compG12 = Competition.builder()
                .id(compG12Id)
                .title("Past CTF G1+G2")
                .status(CompetitionStatus.COMPLETED)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g1, g2)))
                .build();
        Competition compG1Only = Competition.builder()
                .id(compG1OnlyId)
                .title("Active CTF G1")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetGroups(new LinkedHashSet<>(List.of(g1)))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2, s3));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2, u3));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g1, g2, g3));
        when(competitionRepository.findAll()).thenReturn(List.of(compG12, compG1Only));
        when(competitionRepository.findAllCompetitionGroupIds()).thenReturn(List.of(
                new Object[] { compG12Id, g1Id },
                new Object[] { compG12Id, g2Id },
                new Object[] { compG1OnlyId, g1Id }
        ));
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s1Id).competitionId(compG12Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(100).build(),
                Attempt.builder().studentId(s1Id).competitionId(compG1OnlyId).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(50).build(),
                Attempt.builder().studentId(s2Id).competitionId(compG12Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(80).build()
        ));
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(anyList())).thenReturn(Collections.emptyMap());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.of(Collections.emptyList()));

        // Summary mode: s1 sums 100 + 50 = 150, s2 has 80, s3 has 0
        List<LeaderboardService.LeaderboardEntry> summary = leaderboardService.getLeaderboardSnapshot(null, null, null);
        assertThat(summary).hasSize(3);
        assertThat(summary.stream().filter(e -> e.studentId().equals(s1Id)).findFirst().orElseThrow().ctfScore()).isEqualTo(150);
        assertThat(summary.stream().filter(e -> e.studentId().equals(s2Id)).findFirst().orElseThrow().ctfScore()).isEqualTo(80);
        assertThat(summary.stream().filter(e -> e.studentId().equals(s3Id)).findFirst().orElseThrow().ctfScore()).isZero();

        // Specific CTF mode (compG12): shows ONLY Group 1 (s1=100) and Group 2 (s2=80), excludes Group 3 (s3)
        List<LeaderboardService.LeaderboardEntry> compView = leaderboardService.getLeaderboardSnapshot(null, null, compG12Id);
        assertThat(compView).hasSize(2);
        assertThat(compView).extracting(LeaderboardService.LeaderboardEntry::studentId).containsExactly(s1Id, s2Id);
        assertThat(compView.get(0).ctfScore()).isEqualTo(100);
        assertThat(compView.get(1).ctfScore()).isEqualTo(80);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Per-competition scoreboard narrows Flow 1 to Group 2 when both Flow 1 and Group 2 are targeted")
    void testPerCompetitionScoreboardNarrowsFlowWhenGroupSelected() {
        UUID flow1Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        com.arcx.ctfplatform.academic.entity.AcademicFlow flow1 =
                com.arcx.ctfplatform.academic.entity.AcademicFlow.builder().id(flow1Id).name("Поток 1").academicYear("2026").build();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("ГР-1").academicFlow(flow1).build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("ГР-2").academicFlow(flow1).build();

        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();
        Student s1 = Student.builder().id(s1Id).userId(u1Id).academicGroup(g1).studentCode("S1").build();
        Student s2 = Student.builder().id(s2Id).userId(u2Id).academicGroup(g2).studentCode("S2").build();
        User u1 = User.builder().id(u1Id).username("u1").build();
        User u2 = User.builder().id(u2Id).username("u2").build();

        UUID compId = UUID.randomUUID();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Flow1+G2 CTF")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.TARGETED)
                .targetFlows(new LinkedHashSet<>(List.of(flow1)))
                .targetGroups(new LinkedHashSet<>(List.of(g2)))
                .build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2));
        when(academicGroupRepository.findAll()).thenReturn(List.of(g1, g2));
        when(competitionRepository.findAll()).thenReturn(List.of(comp));
        when(competitionRepository.findAllCompetitionFlowIds()).thenReturn(List.<Object[]>of(
                new Object[] { compId, flow1Id }
        ));
        when(competitionRepository.findAllCompetitionGroupIds()).thenReturn(List.<Object[]>of(
                new Object[] { compId, g2Id }
        ));
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s2Id).competitionId(compId).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(75).build()
        ));
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(anyList())).thenReturn(Collections.emptyMap());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.of(Collections.emptyList()));

        List<LeaderboardService.LeaderboardEntry> compView = leaderboardService.getLeaderboardSnapshot(null, null, compId);
        assertThat(compView).hasSize(1);
        assertThat(compView).extracting(LeaderboardService.LeaderboardEntry::studentId).containsExactly(s2Id);
        assertThat(compView.get(0).ctfScore()).isEqualTo(75);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Student viewer sees fullName (ФИО) for own and classmates' entries while masking classmates' studentId and academic fields")
    void studentViewerSeesFullNameWhileMaskingClassmatesAcademicFields() {
        UUID s1Id = UUID.randomUUID();
        UUID s2Id = UUID.randomUUID();
        UUID s3Id = UUID.randomUUID();
        UUID u1Id = UUID.randomUUID();
        UUID u2Id = UUID.randomUUID();
        UUID u3Id = UUID.randomUUID();

        Student s1 = Student.builder()
                .id(s1Id).userId(u1Id).lastName("Иванов").firstName("Иван").middleName("Иванович")
                .studentCode("SECRET-1").build();
        Student s2 = Student.builder()
                .id(s2Id).userId(u2Id).lastName("Петров").firstName("Пётр").middleName("Петрович")
                .studentCode("SECRET-2").build();
        Student s3 = Student.builder()
                .id(s3Id).userId(u3Id).studentCode("SECRET-3").build();

        User u1 = User.builder().id(u1Id).username("ivan_nick")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();
        User u2 = User.builder().id(u2Id).username("petr_nick")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();
        User u3 = User.builder().id(u3Id).username("anon_nick")
                .role(com.arcx.ctfplatform.users.entity.Role.STUDENT).build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2, s3));
        when(userRepository.findAll()).thenReturn(List.of(u1, u2, u3));
        when(studentRepository.findByUserId(u1Id)).thenReturn(Optional.of(s1));
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());
        when(attemptRepository.findAll()).thenReturn(List.of(
                Attempt.builder().studentId(s1Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(40).build(),
                Attempt.builder().studentId(s2Id).taskId(UUID.randomUUID()).isCorrect(true).scoreAwarded(60).build()
        ));
        when(quizAttemptRepository.findAll()).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(labScoreService.getLabSummariesForStudents(anyList())).thenReturn(Collections.emptyMap());
        when(gradingService.loadPreloadedScales()).thenReturn(Optional.of(Collections.emptyList()));

        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        u1, null, u1.getAuthorities()
                )
        );

        List<LeaderboardService.LeaderboardEntry> view = leaderboardService.getLeaderboardSnapshot(null, null);
        assertThat(view).hasSize(3);

        LeaderboardService.LeaderboardEntry ownRow = view.stream()
                .filter(e -> "ivan_nick".equals(e.username()))
                .findFirst().orElseThrow();
        assertThat(ownRow.studentId()).isEqualTo(s1Id);
        assertThat(ownRow.fullName()).isEqualTo("Иванов Иван Иванович");

        LeaderboardService.LeaderboardEntry classmateRow = view.stream()
                .filter(e -> "petr_nick".equals(e.username()))
                .findFirst().orElseThrow();
        assertThat(classmateRow.studentId()).isNull();
        assertThat(classmateRow.fullName()).isEqualTo("Петров Пётр Петрович");
        assertThat(classmateRow.lPercent()).isZero();
        assertThat(classmateRow.kPercent()).isZero();
        assertThat(classmateRow.sScore()).isZero();
        assertThat(classmateRow.recommendedGrade()).isNull();
        assertThat(classmateRow.isEligible()).isFalse();

        LeaderboardService.LeaderboardEntry defaultNamedRow = view.stream()
                .filter(e -> "anon_nick".equals(e.username()))
                .findFirst().orElseThrow();
        assertThat(defaultNamedRow.studentId()).isNull();
        assertThat(defaultNamedRow.fullName()).isNull();
        assertThat(defaultNamedRow.username()).doesNotContain("SECRET-3");
    }
}
