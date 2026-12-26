package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.dto.ChallengeSubmitResponse;
import com.arcx.ctfplatform.attempts.service.AttemptService;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.tests.dto.TestRequest;
import com.arcx.ctfplatform.tests.dto.TestResponse;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TestServiceTest {

    @Mock
    private TestRepository testRepository;
    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private AttemptService attemptService;
    @Mock
    private IMapping<com.arcx.ctfplatform.tests.entity.Test, TestResponse> testMapper;
    @Mock
    private LeaderboardService leaderboardService;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private QuizQuestionRepository quizQuestionRepository;
    @Mock
    private QuizOptionRepository quizOptionRepository;

    private TestService testService;

    @BeforeEach
    void setUp() {
        testService = new TestService(
                testRepository,
                ctfTaskRepository,
                attemptService,
                testMapper,
                new CtfTaskResponse.Mapper(),
                leaderboardService
        );
        testService.setStudentRepository(studentRepository);
        testService.setQuizAttemptRepository(quizAttemptRepository);
    }

    @Test
    @DisplayName("Issue #45: getChallengesForTestForCaller blocks student before starting QuizAttempt and filters RESERVE once started")
    void testGetChallengesRequiresActiveAttemptAndFiltersReserveForStudents() {
        UUID testId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();

        CtfTask mainTask = new CtfTask();
        mainTask.setId(UUID.randomUUID());
        mainTask.setTitle("Main Task");
        mainTask.setPool("MAIN");

        CtfTask reserveTask = new CtfTask();
        reserveTask.setId(UUID.randomUUID());
        reserveTask.setTitle("Reserve Task");
        reserveTask.setPool("RESERVE");

        com.arcx.ctfplatform.tests.entity.Test test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("Published Test")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(mainTask, reserveTask))
                .build();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        User adminUser = User.builder().id(UUID.randomUUID()).role(Role.ADMIN).build();
        Student activeStudent = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(testRepository.findById(testId)).thenReturn(Optional.of(test));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(activeStudent));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of());

        // Before startQuiz -> must be denied (#45)
        assertThrows(
                AccessDeniedException.class,
                () -> testService.getChallengesForTestForCaller(testId, studentUser)
        );

        // After startQuiz -> non-expired IN_PROGRESS attempt unlocks non-RESERVE tasks
        QuizAttempt activeAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(5, ChronoUnit.MINUTES))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(activeAttempt));

        List<CtfTaskResponse> studentTasks = testService.getChallengesForTestForCaller(testId, studentUser);
        assertEquals(1, studentTasks.size());
        assertEquals(mainTask.getId(), studentTasks.get(0).id());

        // Staff sees both MAIN and RESERVE without needing QuizAttempt
        List<CtfTaskResponse> adminTasks = testService.getChallengesForTestForCaller(testId, adminUser);
        assertEquals(2, adminTasks.size());
    }

    @Test
    @DisplayName("submitChallengeFlag rejects RESERVE task in test")
    void testSubmitChallengeFlagRejectsReserveTask() {
        UUID testId = UUID.randomUUID();
        UUID reserveTaskId = UUID.randomUUID();
        CtfTask reserveTask = new CtfTask();
        reserveTask.setId(reserveTaskId);
        reserveTask.setTitle("Reserve Task");
        reserveTask.setPool("RESERVE");

        com.arcx.ctfplatform.tests.entity.Test test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("Published Test")
                .status(TestStatus.PUBLISHED)
                .tasks(List.of(reserveTask))
                .build();

        User student = User.builder().id(UUID.randomUUID()).role(Role.STUDENT).build();
        when(testRepository.findById(testId)).thenReturn(Optional.of(test));

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> testService.submitChallengeFlag(testId, reserveTaskId, "CTF{flag}", student)
        );

        assertEquals("Task is not available", ex.getMessage());
        verify(attemptService, never()).submitFlag(any(), any(), any());
    }

    @Test
    @DisplayName("Issue #77: submitChallengeFlag verifies attempt for specific testId with 90s grace and avoids double SSE broadcast")
    void testSubmitChallengeFlagBindsToTestIdAndUses90sGrace() {
        UUID testId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();

        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Test CTF");
        task.setPool("MAIN");

        com.arcx.ctfplatform.tests.entity.Test test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT 1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(List.of(task))
                .build();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        Student activeStudent = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();

        when(testRepository.findById(testId)).thenReturn(Optional.of(test));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(activeStudent));
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of());

        IllegalStateException noAttempt = assertThrows(
                IllegalStateException.class,
                () -> testService.submitChallengeFlag(testId, taskId, "CTF{ok}", studentUser)
        );
        assertEquals("No active attempt found for this quiz", noAttempt.getMessage());

        // 45 seconds past 30m limit -> within unified 90s submit grace window (#77)
        QuizAttempt within90sGrace = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(30, ChronoUnit.MINUTES).minusSeconds(45))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();
        when(quizAttemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(within90sGrace));
        when(attemptService.submitFlag(userId, taskId, "CTF{ok}"))
                .thenReturn(new ChallengeSubmitResponse(taskId, true, "Флаг принят! Начислено баллов: 100", 100));

        ChallengeSubmitResponse resp = testService.submitChallengeFlag(testId, taskId, "CTF{ok}", studentUser);
        assertTrue(resp.isCorrect());
        assertEquals(100, resp.pointsAdded());
        // AttemptService already broadcasts update; TestService must not duplicate it (#77)
        verify(leaderboardService, never()).broadcastUpdate();
    }

    @Test
    @DisplayName("Issue #76, #75, #116: updateTest clears ktNumber, preserves passingScore/questionsCount, and blocks unanswerable PUBLISHED tests")
    void testUpdateTestPreservesPassingScoreQuestionsCountAndValidatesPublishedQuestions() {
        testService.setQuizQuestionRepository(quizQuestionRepository);
        testService.setQuizOptionRepository(quizOptionRepository);

        var kt3Variant1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .title("КТ-3 (вариант 1)").type(TestType.CONTROL_POINT).build();
        assertEquals(3, kt3Variant1.getEffectiveKtNumber());

        var ktWithYear = com.arcx.ctfplatform.tests.entity.Test.builder()
                .title("Контрольная точка по сетям (2026)").type(TestType.CONTROL_POINT).build();
        assertNull(ktWithYear.getEffectiveKtNumber());

        UUID testId = UUID.randomUUID();
        UUID qId = UUID.randomUUID();
        var existing = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("КТ 2")
                .status(TestStatus.DRAFT)
                .type(TestType.CONTROL_POINT)
                .ktNumber(2)
                .passingScore(65)
                .questionsCount(3)
                .timeLimitMinutes(45)
                .build();
        QuizQuestion brokenRadio = QuizQuestion.builder()
                .id(qId).testId(testId).type("RADIO").text("Broken Q").points(10).ordering(1).build();
        QuizOption wrongOpt = QuizOption.builder()
                .id(UUID.randomUUID()).questionId(qId).optionText("Wrong").isCorrect(false).build();

        testService.setQuizQuestionRepository(quizQuestionRepository);
        testService.setQuizOptionRepository(quizOptionRepository);
        when(testRepository.findById(testId)).thenReturn(Optional.of(existing));
        when(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(brokenRadio));
        when(quizOptionRepository.findAllByQuestionIdIn(List.of(qId))).thenReturn(List.of(wrongOpt));

        // Publishing with a graded question that has 0 correct options must fail (#75)
        TestRequest publishBrokenReq = new TestRequest(
                "КТ по криптографии", null, TestStatus.PUBLISHED, 45, null, 0, null, TestType.CONTROL_POINT, null
        );
        assertThrows(IllegalStateException.class, () -> testService.updateTest(testId, publishBrokenReq));

        // Once the option is marked correct, publishing succeeds, keeps passingScore=65, and computes questionsCount=1 (#116)
        QuizOption rightOpt = QuizOption.builder()
                .id(UUID.randomUUID()).questionId(qId).optionText("Right").isCorrect(true).build();
        when(quizOptionRepository.findAllByQuestionIdIn(List.of(qId))).thenReturn(List.of(rightOpt));
        when(testRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(testMapper.mapping(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            return new TestResponse(t.getId(), t.getTitle(), t.getDescription(), t.getStatus(),
                    t.getTimeLimitMinutes(), t.getPassingScore(), t.getQuestionsCount(), t.getCompetitionId(),
                    null, null, t.getType(), t.getKtNumber(), 0);
        });

        TestResponse updated = testService.updateTest(testId, publishBrokenReq);
        assertNull(updated.ktNumber());
        assertEquals(65, existing.getPassingScore());
        assertEquals(1, existing.getQuestionsCount());
        assertEquals(1, updated.questionsCount());
        assertEquals(10, updated.maxScore());
    }

    @Test
    @DisplayName("Audience scoping: student sees only ALL + own group/stream published tests and is blocked from other groups' tests")
    void testAudienceScopingForPublishedTests() {
        UUID flow1Id = UUID.randomUUID();
        UUID group1Id = UUID.randomUUID();
        UUID group2Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Поток 1").academicYear("2026").build();
        AcademicGroup g1 = AcademicGroup.builder().id(group1Id).name("ГР-1").academicFlow(flow1).build();
        AcademicGroup g2 = AcademicGroup.builder().id(group2Id).name("ГР-2").build();

        var testAll = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("All Test").status(TestStatus.PUBLISHED)
                .visibilityScope(VisibilityScope.ALL).build();
        var testStream1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("Stream 1 Test").status(TestStatus.PUBLISHED)
                .visibilityScope(VisibilityScope.TARGETED).targetFlows(java.util.Set.of(flow1)).build();
        var testGroup2 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).title("Group 2 Test").status(TestStatus.PUBLISHED)
                .visibilityScope(VisibilityScope.TARGETED).targetGroups(java.util.Set.of(g2)).build();

        UUID userId = UUID.randomUUID();
        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        Student student1 = Student.builder()
                .id(UUID.randomUUID()).userId(userId).academicGroup(g1).status(StudentStatus.ACTIVE).build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student1));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(testAll, testStream1, testGroup2));
        when(testRepository.findById(testGroup2.getId())).thenReturn(Optional.of(testGroup2));
        when(testMapper.mapping(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            return new TestResponse(t.getId(), t.getTitle(), t.getDescription(), t.getStatus(),
                    t.getTimeLimitMinutes(), t.getPassingScore(), t.getQuestionsCount(), t.getCompetitionId(),
                    null, null, t.getType(), t.getKtNumber(), 0);
        });

        List<TestResponse> visible = testService.getPublishedTestsForCaller(studentUser);
        assertEquals(2, visible.size());
        assertTrue(visible.stream().anyMatch(t -> t.id().equals(testAll.getId())));
        assertTrue(visible.stream().anyMatch(t -> t.id().equals(testStream1.getId())));

        assertThrows(AccessDeniedException.class,
                () -> testService.getChallengesForTestForCaller(testGroup2.getId(), studentUser));
    }

    @Test
    void publishTestWithTextQuestionWithoutOptionsSucceeds() {
        UUID testId = UUID.randomUUID();
        var existing = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("Test with TEXT")
                .status(TestStatus.DRAFT)
                .timeLimitMinutes(30)
                .build();
        var textQuestion = QuizQuestion.builder()
                .id(UUID.randomUUID())
                .testId(testId)
                .type("TEXT")
                .text("Describe SQLi")
                .points(10)
                .ordering(1)
                .build();

        testService.setQuizQuestionRepository(quizQuestionRepository);
        testService.setQuizOptionRepository(quizOptionRepository);
        when(testRepository.findById(testId)).thenReturn(Optional.of(existing));
        when(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(textQuestion));
        when(quizOptionRepository.findAllByQuestionIdIn(any())).thenReturn(List.of());
        when(testRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(testMapper.mapping(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            return new TestResponse(t.getId(), t.getTitle(), t.getDescription(), t.getStatus(),
                    t.getTimeLimitMinutes(), t.getPassingScore(), t.getQuestionsCount(), t.getCompetitionId(),
                    null, null, t.getType(), t.getKtNumber(), 10);
        });

        TestResponse res = testService.updateTest(
                testId,
                new TestRequest("Test with TEXT", null, TestStatus.PUBLISHED, 30, 50, 1, null, null, null)
        );
        assertEquals(TestStatus.PUBLISHED, res.status());
    }

    @Test
    @DisplayName("cloneTest creates DRAFT copy and deep-copies all questions and options")
    void cloneTestDeepCopiesQuestionsAndOptions() {
        UUID sourceTestId = UUID.randomUUID();
        UUID q1Id = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test source = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(sourceTestId)
                .title("КТ 1: Сети")
                .description("Проверка знаний")
                .status(TestStatus.PUBLISHED)
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .timeLimitMinutes(45)
                .passingScore(60)
                .questionsCount(1)
                .visibilityScope(VisibilityScope.ALL)
                .build();

        QuizQuestion q1 = QuizQuestion.builder()
                .id(q1Id)
                .testId(sourceTestId)
                .type("RADIO")
                .text("Порт HTTPS?")
                .description("Подсказка")
                .points(10)
                .ordering(1)
                .build();
        QuizOption o1 = QuizOption.builder()
                .id(UUID.randomUUID())
                .questionId(q1Id)
                .optionText("443")
                .isCorrect(true)
                .sequenceOrder(1)
                .build();
        QuizOption o2 = QuizOption.builder()
                .id(UUID.randomUUID())
                .questionId(q1Id)
                .optionText("80")
                .isCorrect(false)
                .sequenceOrder(2)
                .build();

        testService.setQuizQuestionRepository(quizQuestionRepository);
        testService.setQuizOptionRepository(quizOptionRepository);

        when(testRepository.findById(sourceTestId)).thenReturn(Optional.of(source));
        when(testRepository.save(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            if (t.getId() == null) t.setId(UUID.randomUUID());
            return t;
        });
        when(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(sourceTestId)).thenReturn(List.of(q1));
        when(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(org.mockito.ArgumentMatchers.argThat(id -> id != null && !id.equals(sourceTestId))))
                .thenReturn(List.of(q1));
        when(quizQuestionRepository.save(any())).thenAnswer(inv -> {
            QuizQuestion q = inv.getArgument(0);
            if (q.getId() == null) q.setId(UUID.randomUUID());
            return q;
        });
        when(quizOptionRepository.findAllByQuestionIdIn(List.of(q1Id))).thenReturn(List.of(o1, o2));
        java.util.List<QuizOption> savedOptions = new java.util.ArrayList<>();
        when(quizOptionRepository.saveAll(any())).thenAnswer(inv -> {
            Iterable<QuizOption> iter = inv.getArgument(0);
            iter.forEach(opt -> {
                if (opt.getId() == null) opt.setId(UUID.randomUUID());
                savedOptions.add(opt);
            });
            return savedOptions;
        });
        when(testMapper.mapping(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            return new TestResponse(t.getId(), t.getTitle(), t.getDescription(), t.getStatus(),
                    t.getTimeLimitMinutes(), t.getPassingScore(), t.getQuestionsCount(), t.getCompetitionId(),
                    null, null, t.getType(), t.getKtNumber(), 10);
        });

        TestResponse copy = testService.cloneTest(sourceTestId);

        assertEquals("КТ 1: Сети (копия)", copy.title());
        assertEquals(TestStatus.DRAFT, copy.status());
        assertEquals(45, copy.timeLimitMinutes());
        assertEquals(60, copy.passingScore());
        assertEquals(1, copy.ktNumber());
        assertEquals(TestType.CONTROL_POINT, copy.type());
        assertEquals(2, savedOptions.size());
        assertTrue(savedOptions.stream().anyMatch(o -> "443".equals(o.getOptionText()) && o.isCorrect()));
        assertTrue(savedOptions.stream().anyMatch(o -> "80".equals(o.getOptionText()) && !o.isCorrect()));
        assertTrue(savedOptions.stream().noneMatch(o -> q1Id.equals(o.getQuestionId())));
    }

    @Test
    @DisplayName("cloneQuestion appends deep copy with next ordering and preserved options")
    void cloneQuestionAppendsWithNextOrdering() {
        UUID testId = UUID.randomUUID();
        UUID q1Id = UUID.randomUUID();
        com.arcx.ctfplatform.tests.entity.Test test = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("Test A")
                .status(TestStatus.DRAFT)
                .questionsCount(2)
                .build();
        QuizQuestion q1 = QuizQuestion.builder()
                .id(q1Id).testId(testId).type("CHECKBOX").text("Select tools").points(15).ordering(1).build();
        QuizQuestion q2 = QuizQuestion.builder()
                .id(UUID.randomUUID()).testId(testId).type("TEXT").text("Explain").points(5).ordering(2).build();
        QuizOption opt = QuizOption.builder()
                .id(UUID.randomUUID()).questionId(q1Id).optionText("nmap").isCorrect(true).sequenceOrder(1).build();

        testService.setQuizQuestionRepository(quizQuestionRepository);
        testService.setQuizOptionRepository(quizOptionRepository);

        when(testRepository.findById(testId)).thenReturn(Optional.of(test));
        when(quizQuestionRepository.findById(q1Id)).thenReturn(Optional.of(q1));
        when(quizQuestionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(q1, q2));
        when(quizQuestionRepository.save(any())).thenAnswer(inv -> {
            QuizQuestion q = inv.getArgument(0);
            if (q.getId() == null) q.setId(UUID.randomUUID());
            return q;
        });
        when(quizOptionRepository.findAllByQuestionIdIn(List.of(q1Id))).thenReturn(List.of(opt));
        when(quizOptionRepository.saveAll(any())).thenAnswer(inv -> {
            List<QuizOption> list = (List<QuizOption>) inv.getArgument(0);
            list.forEach(o -> {
                if (o.getId() == null) o.setId(UUID.randomUUID());
            });
            return list;
        });
        when(testRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        var result = testService.cloneQuestion(testId, q1Id);

        assertEquals(3, result.question().ordering());
        assertEquals("Select tools", result.question().text());
        assertEquals("CHECKBOX", result.question().type());
        assertEquals(15, result.question().points());
        assertTrue(!q1Id.equals(result.question().id()));
        assertEquals(1, result.options().size());
        assertEquals("nmap", result.options().get(0).optionText());
        assertTrue(result.options().get(0).isCorrect());
        assertEquals(3, test.getQuestionsCount());
    }

    @Test
    @DisplayName("updateTest coerces requiredForCtfAccess to false when competitionId is null")
    void updateTestClearsRequiredFlagWithoutCompetition() {
        UUID testId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        var existing = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("Gate Test")
                .status(TestStatus.DRAFT)
                .timeLimitMinutes(30)
                .passingScore(50)
                .competitionId(compId)
                .requiredForCtfAccess(true)
                .build();

        when(testRepository.findById(testId)).thenReturn(Optional.of(existing));
        when(testRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(testMapper.mapping(any())).thenAnswer(inv -> new TestResponse.Mapper().mapping(inv.getArgument(0)));

        TestResponse kept = testService.updateTest(
                testId,
                new TestRequest("Gate Test", null, TestStatus.DRAFT, 30, 50, 0, compId, TestType.LECTURE, null,
                        VisibilityScope.ALL, List.of(), List.of(), Boolean.TRUE)
        );
        assertTrue(kept.requiredForCtfAccess());

        TestResponse cleared = testService.updateTest(
                testId,
                new TestRequest("Gate Test", null, TestStatus.DRAFT, 30, 50, 0, null, TestType.LECTURE, null,
                        VisibilityScope.ALL, List.of(), List.of(), Boolean.TRUE)
        );
        assertTrue(!cleared.requiredForCtfAccess());
    }

    @Test
    @DisplayName("cloneTest copies requiredForCtfAccess into DRAFT copy")
    void cloneTestCopiesRequiredFlag() {
        UUID sourceId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        var source = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(sourceId)
                .title("Entry Test")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .passingScore(50)
                .competitionId(compId)
                .requiredForCtfAccess(true)
                .build();

        when(testRepository.findById(sourceId)).thenReturn(Optional.of(source));
        when(testRepository.save(any())).thenAnswer(inv -> {
            com.arcx.ctfplatform.tests.entity.Test t = inv.getArgument(0);
            if (t.getId() == null) t.setId(UUID.randomUUID());
            return t;
        });
        when(testMapper.mapping(any())).thenAnswer(inv -> new TestResponse.Mapper().mapping(inv.getArgument(0)));

        TestResponse cloned = testService.cloneTest(sourceId);
        assertEquals(TestStatus.DRAFT, cloned.status());
        assertEquals(compId, cloned.competitionId());
        assertTrue(cloned.requiredForCtfAccess());
    }

    @Test
    @DisplayName("updateTest persists maxAttempts, showAnswersAfterSubmit, and clears answersVisibleUntil when hidden")
    void updateTestPersistsReviewVisibilityAndMaxAttempts() {
        UUID testId = UUID.randomUUID();
        Instant deadline = Instant.parse("2026-12-31T23:59:00Z");
        var existing = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId).title("T").status(TestStatus.DRAFT).timeLimitMinutes(30).passingScore(50).build();
        when(testRepository.findById(testId)).thenReturn(Optional.of(existing));
        when(testRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(testMapper.mapping(any())).thenAnswer(inv -> new TestResponse.Mapper().mapping(inv.getArgument(0)));

        TestResponse withDeadline = testService.updateTest(testId, new TestRequest(
                "T", null, TestStatus.DRAFT, 30, 50, 0, null, TestType.LECTURE, null,
                VisibilityScope.ALL, List.of(), List.of(), false, true, deadline, 3
        ));
        assertTrue(withDeadline.showAnswersAfterSubmit());
        assertEquals(deadline, withDeadline.answersVisibleUntil());
        assertEquals(3, withDeadline.maxAttempts());

        TestResponse hidden = testService.updateTest(testId, new TestRequest(
                "T", null, TestStatus.DRAFT, 30, 50, 0, null, TestType.LECTURE, null,
                VisibilityScope.ALL, List.of(), List.of(), false, false, deadline, 2
        ));
        assertTrue(!hidden.showAnswersAfterSubmit());
        assertNull(hidden.answersVisibleUntil());
        assertEquals(2, hidden.maxAttempts());
    }
}
