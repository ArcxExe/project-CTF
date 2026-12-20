package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptReviewResponse;
import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptSummaryResponse;
import com.arcx.ctfplatform.tests.dto.QuizReviewUpdateRequest;
import com.arcx.ctfplatform.tests.dto.StudentQuizReviewResponse;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptAnswer;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizOption;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import com.arcx.ctfplatform.tests.repository.QuizAttemptAnswerRepository;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizOptionRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class QuizReviewServiceTest {

    @Mock
    private QuizAttemptRepository attemptRepository;
    @Mock
    private QuizAttemptAnswerRepository answerRepository;
    @Mock
    private QuizQuestionRepository questionRepository;
    @Mock
    private QuizOptionRepository optionRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private LeaderboardService leaderboardService;
    @Mock
    private AuditService auditService;

    private QuizReviewService reviewService;

    private UUID testId;
    private UUID studentId;
    private UUID userId;
    private UUID reviewerId;
    private UUID attemptId;
    private UUID radioQId;
    private UUID textQId;
    private UUID correctOptId;
    private UUID wrongOptId;
    private User reviewer;
    private Student student;
    private Test ktTest;
    private QuizQuestion radioQ;
    private QuizQuestion textQ;
    private QuizOption correctOpt;
    private QuizOption wrongOpt;

    @BeforeEach
    void setUp() {
        reviewService = new QuizReviewService(
                attemptRepository,
                answerRepository,
                questionRepository,
                optionRepository,
                testRepository,
                studentRepository,
                userRepository,
                leaderboardService,
                auditService
        );
        testId = UUID.randomUUID();
        studentId = UUID.randomUUID();
        userId = UUID.randomUUID();
        reviewerId = UUID.randomUUID();
        attemptId = UUID.randomUUID();
        radioQId = UUID.randomUUID();
        textQId = UUID.randomUUID();
        correctOptId = UUID.randomUUID();
        wrongOptId = UUID.randomUUID();

        reviewer = User.builder().id(reviewerId).username("teacher").role(Role.INSTRUCTOR).build();
        AcademicGroup group = AcademicGroup.builder().id(UUID.randomUUID()).name("ИБ-21").build();
        student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Иван")
                .lastName("Иванов")
                .studentCode("IB-01")
                .academicGroup(group)
                .kt1ManualOverride(true)
                .build();
        ktTest = Test.builder()
                .id(testId)
                .title("КТ1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();
        radioQ = QuizQuestion.builder()
                .id(radioQId).testId(testId).type("RADIO").text("Что такое XSS?").points(5).ordering(1).build();
        textQ = QuizQuestion.builder()
                .id(textQId).testId(testId).type("TEXT").text("Опишите защиту от CSRF").description("**Важно:** укажите заголовок").points(10).ordering(2).build();
        correctOpt = QuizOption.builder()
                .id(correctOptId).questionId(radioQId).optionText("Cross-Site Scripting").isCorrect(true).sequenceOrder(1).build();
        wrongOpt = QuizOption.builder()
                .id(wrongOptId).questionId(radioQId).optionText("SQL Injection").isCorrect(false).sequenceOrder(2).build();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("listAttemptsForTest returns pending first with ungraded count and manual KT override flag")
    void listAttemptsReturnsPendingFirstAndOverrideFlag() {
        QuizAttempt pending = QuizAttempt.builder()
                .id(attemptId)
                .quizId(testId)
                .studentId(studentId)
                .status(QuizAttemptStatus.PENDING_REVIEW)
                .score(0.0)
                .startedAt(Instant.parse("2026-12-19T10:00:00Z"))
                .completedAt(Instant.parse("2026-12-19T10:15:00Z"))
                .build();

        when(testRepository.findById(testId)).thenReturn(Optional.of(ktTest));
        when(attemptRepository.findAllByQuizIdAndStatusIn(eq(testId), any())).thenReturn(List.of(pending));
        when(questionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(radioQ, textQ));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student));
        when(answerRepository.findAllByAttemptIdIn(List.of(attemptId))).thenReturn(List.of());

        List<AdminQuizAttemptSummaryResponse> result = reviewService.listAttemptsForTest(testId, "ALL", null, "иван");
        assertThat(result).hasSize(1);
        AdminQuizAttemptSummaryResponse summary = result.get(0);
        assertThat(summary.status()).isEqualTo(QuizAttemptStatus.PENDING_REVIEW);
        assertThat(summary.score()).isNull();
        assertThat(summary.maxScore()).isEqualTo(15.0);
        assertThat(summary.textQuestionsCount()).isEqualTo(1);
        assertThat(summary.ungradedQuestionsCount()).isEqualTo(1);
        assertThat(summary.hasManualKtOverride()).isTrue();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Draft save keeps PENDING_REVIEW and score=0; finalize blocked while TEXT is ungraded")
    void draftSaveAndFinalizeGuard() {
        QuizAttempt pending = QuizAttempt.builder()
                .id(attemptId).quizId(testId).studentId(studentId)
                .status(QuizAttemptStatus.PENDING_REVIEW).score(0.0)
                .build();
        QuizAttemptAnswer radioAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(radioQId)
                .selectedOptionIds(List.of(correctOptId.toString().toLowerCase()))
                .autoIsCorrect(true).autoPoints(5.0).awardedPoints(5.0).manuallyGraded(false).build();
        QuizAttemptAnswer textAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(textQId)
                .textAnswer("SameSite=Lax + CSRF token")
                .autoIsCorrect(null).autoPoints(0.0).awardedPoints(0.0).manuallyGraded(false).build();

        when(attemptRepository.findByIdWithLock(attemptId)).thenReturn(Optional.of(pending));
        when(attemptRepository.findById(attemptId)).thenReturn(Optional.of(pending));
        when(testRepository.findById(testId)).thenReturn(Optional.of(ktTest));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(questionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(radioQ, textQ));
        when(optionRepository.findAllByQuestionIdIn(any())).thenReturn(List.of(correctOpt, wrongOpt));
        when(answerRepository.findAllByAttemptId(attemptId)).thenReturn(List.of(radioAns, textAns));
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        // Finalize rejected when TEXT question is not graded
        assertThatThrownBy(() -> reviewService.reviewAttempt(
                attemptId,
                new QuizReviewUpdateRequest(List.of(), "коммент", true),
                reviewer
        )).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("свободным ответом");

        // Reject negative points
        assertThatThrownBy(() -> reviewService.reviewAttempt(
                attemptId,
                new QuizReviewUpdateRequest(
                        List.of(new QuizReviewUpdateRequest.AnswerGradeItem(textQId, null, -1.0, null)),
                        null,
                        false
                ),
                reviewer
        )).isInstanceOf(IllegalArgumentException.class);

        // Draft save keeps PENDING_REVIEW and does not broadcast leaderboard
        AdminQuizAttemptReviewResponse draft = reviewService.reviewAttempt(
                attemptId,
                new QuizReviewUpdateRequest(
                        List.of(new QuizReviewUpdateRequest.AnswerGradeItem(radioQId, null, 2.5, "Частично")),
                        "Черновик",
                        false
                ),
                reviewer
        );
        assertThat(draft.status()).isEqualTo(QuizAttemptStatus.PENDING_REVIEW);
        assertThat(draft.score()).isNull();
        assertThat(draft.ungradedTextQuestionsCount()).isEqualTo(1);
        verify(leaderboardService, never()).broadcastUpdate();
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Finalize grades TEXT with bonus above max and lowers RADIO score, then broadcasts leaderboard and logs audit")
    void finalizeWithBonusAndLoweredPoints() {
        QuizAttempt pending = QuizAttempt.builder()
                .id(attemptId).quizId(testId).studentId(studentId)
                .status(QuizAttemptStatus.PENDING_REVIEW).score(0.0)
                .build();
        QuizAttemptAnswer radioAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(radioQId)
                .selectedOptionIds(List.of(correctOptId.toString().toLowerCase()))
                .autoIsCorrect(true).autoPoints(5.0).awardedPoints(5.0).manuallyGraded(false).build();
        QuizAttemptAnswer textAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(textQId)
                .textAnswer("Отличный ответ")
                .autoIsCorrect(null).autoPoints(0.0).awardedPoints(0.0).manuallyGraded(false).build();

        when(attemptRepository.findByIdWithLock(attemptId)).thenReturn(Optional.of(pending));
        when(attemptRepository.findById(attemptId)).thenReturn(Optional.of(pending));
        when(testRepository.findById(testId)).thenReturn(Optional.of(ktTest));
        when(studentRepository.findById(studentId)).thenReturn(Optional.of(student));
        when(questionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(radioQ, textQ));
        when(optionRepository.findAllByQuestionIdIn(any())).thenReturn(List.of(correctOpt, wrongOpt));
        when(answerRepository.findAllByAttemptId(attemptId)).thenReturn(List.of(radioAns, textAns));
        when(userRepository.findAllById(any())).thenReturn(List.of(reviewer));
        when(attemptRepository.save(any(QuizAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        AdminQuizAttemptReviewResponse completed = reviewService.reviewAttempt(
                attemptId,
                new QuizReviewUpdateRequest(
                        List.of(
                                new QuizReviewUpdateRequest.AnswerGradeItem(radioQId, false, 2.5, "Понизил"),
                                new QuizReviewUpdateRequest.AnswerGradeItem(textQId, true, 12.0, "Бонус +2")
                        ),
                        "Проверено",
                        true
                ),
                reviewer
        );

        assertThat(completed.status()).isEqualTo(QuizAttemptStatus.COMPLETED);
        assertThat(completed.score()).isEqualTo(14.5);
        assertThat(completed.maxScore()).isEqualTo(15.0);
        assertThat(completed.ungradedTextQuestionsCount()).isEqualTo(0);
        verify(leaderboardService).broadcastUpdate();
        verify(auditService).logEvent(
                eq(reviewerId), eq("teacher"), eq("INSTRUCTOR"),
                eq("QUIZ_MANUAL_REVIEW"), eq(attemptId.toString()),
                any(), eq("COMPLETED (score=14.5)"), eq(null)
        );
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Student review hides score and verdicts while PENDING_REVIEW, shows them when COMPLETED without leaking option keys")
    void studentReviewVisibilityRules() {
        QuizAttempt pending = QuizAttempt.builder()
                .id(attemptId).quizId(testId).studentId(studentId)
                .status(QuizAttemptStatus.PENDING_REVIEW).score(5.0)
                .draftAnswers(Map.of(
                        radioQId.toString(), List.of(correctOptId.toString()),
                        textQId.toString(), List.of("My Essay")
                ))
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(attemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(pending));
        when(questionRepository.findAllByTestIdOrderByOrderingAsc(testId)).thenReturn(List.of(radioQ, textQ));
        when(optionRepository.findAllByQuestionIdIn(any())).thenReturn(List.of(correctOpt, wrongOpt));
        when(answerRepository.findAllByAttemptId(attemptId)).thenReturn(List.of());

        StudentQuizReviewResponse pendingView = reviewService.getStudentReview(testId, userId);
        assertThat(pendingView.status()).isEqualTo(QuizAttemptStatus.PENDING_REVIEW);
        assertThat(pendingView.score()).isNull();
        assertThat(pendingView.reviewComment()).isNull();
        assertThat(pendingView.answers().get(1).textAnswer()).isEqualTo("My Essay");
        assertThat(pendingView.answers().get(1).description()).isEqualTo("**Важно:** укажите заголовок");
        assertThat(pendingView.answers().get(1).awardedPoints()).isNull();
        assertThat(pendingView.answers().get(1).verdict()).isNull();

        QuizAttempt completed = QuizAttempt.builder()
                .id(attemptId).quizId(testId).studentId(studentId)
                .status(QuizAttemptStatus.COMPLETED).score(11.5)
                .reviewComment("Хорошая работа")
                .build();
        QuizAttemptAnswer radioAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(radioQId)
                .selectedOptionIds(List.of(wrongOptId.toString()))
                .autoIsCorrect(false).autoPoints(0.0).manualIsCorrect(false).awardedPoints(2.5)
                .manuallyGraded(true).manualComment("Частичный зачёт").build();
        QuizAttemptAnswer textAns = QuizAttemptAnswer.builder()
                .attemptId(attemptId).questionId(textQId)
                .textAnswer("My Essay")
                .manualIsCorrect(true).awardedPoints(9.0).manuallyGraded(true).manualComment("Почти полно").build();

        when(attemptRepository.findAllByQuizIdAndStudentId(testId, studentId)).thenReturn(List.of(completed));
        when(answerRepository.findAllByAttemptId(attemptId)).thenReturn(List.of(radioAns, textAns));

        StudentQuizReviewResponse completedView = reviewService.getStudentReview(testId, userId);
        assertThat(completedView.status()).isEqualTo(QuizAttemptStatus.COMPLETED);
        assertThat(completedView.score()).isEqualTo(11.5);
        assertThat(completedView.maxScore()).isEqualTo(15.0);
        assertThat(completedView.answers().get(0).selectedOptionTexts()).containsExactly("SQL Injection");
        assertThat(completedView.answers().get(0).verdict()).isEqualTo("PARTIAL");
        assertThat(completedView.answers().get(0).awardedPoints()).isEqualTo(2.5);
        assertThat(completedView.answers().get(1).verdict()).isEqualTo("PARTIAL");
        assertThat(completedView.answers().get(1).manualComment()).isEqualTo("Почти полно");
    }
}
