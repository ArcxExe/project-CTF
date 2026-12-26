package com.arcx.ctfplatform.tests.controller;

import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptReviewResponse;
import com.arcx.ctfplatform.tests.dto.AdminQuizAttemptSummaryResponse;
import com.arcx.ctfplatform.tests.dto.GrantAttemptRequest;
import com.arcx.ctfplatform.tests.dto.QuizOptionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizOptionRequest;
import com.arcx.ctfplatform.tests.dto.QuizOptionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizQuestionRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionWithOptionsAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizReviewUpdateRequest;
import com.arcx.ctfplatform.tests.dto.TestStudentAttemptGrantResponse;
import com.arcx.ctfplatform.tests.service.QuizReviewService;
import com.arcx.ctfplatform.tests.service.QuizService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/quizzes")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminQuizController {

    private final QuizService quizService;
    private final QuizReviewService quizReviewService;

    @PostMapping("/tests/{testId}/questions")
    public ResponseEntity<QuizQuestionAdminResponse> addQuestion(
            @PathVariable UUID testId,
            @Valid @RequestBody QuizQuestionRequest request) {
        return ResponseEntity.ok(QuizQuestionAdminResponse.from(quizService.addQuestion(testId, request)));
    }

    @PostMapping("/questions/{questionId}/options")
    public ResponseEntity<QuizOptionAdminResponse> addOption(
            @PathVariable UUID questionId,
            @Valid @RequestBody QuizOptionRequest request) {
        return ResponseEntity.ok(QuizOptionAdminResponse.from(quizService.addOption(questionId, request)));
    }

    @PutMapping("/questions/{questionId}")
    public ResponseEntity<QuizQuestionAdminResponse> updateQuestion(
            @PathVariable UUID questionId,
            @Valid @RequestBody QuizQuestionUpdateRequest request) {
        return ResponseEntity.ok(QuizQuestionAdminResponse.from(quizService.updateQuestion(questionId, request)));
    }

    @DeleteMapping("/questions/{questionId}")
    public ResponseEntity<Void> deleteQuestion(@PathVariable UUID questionId) {
        quizService.deleteQuestion(questionId);
        return ResponseEntity.ok().build();
    }

    @PutMapping("/options/{optionId}")
    public ResponseEntity<QuizOptionAdminResponse> updateOption(
            @PathVariable UUID optionId,
            @Valid @RequestBody QuizOptionUpdateRequest request) {
        return ResponseEntity.ok(QuizOptionAdminResponse.from(quizService.updateOption(optionId, request)));
    }

    @DeleteMapping("/options/{optionId}")
    public ResponseEntity<Void> deleteOption(@PathVariable UUID optionId) {
        quizService.deleteOption(optionId);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/tests/{testId}/questions")
    public ResponseEntity<List<QuizQuestionWithOptionsAdminResponse>> getTestQuestionsAdmin(@PathVariable UUID testId) {
        return ResponseEntity.ok(quizService.getAdminQuestionsWithOptions(testId));
    }

    @GetMapping("/pending-counts")
    public ResponseEntity<Map<UUID, Long>> getPendingReviewCounts() {
        return ResponseEntity.ok(quizReviewService.getPendingReviewCounts());
    }

    @GetMapping("/tests/{testId}/attempts")
    public ResponseEntity<List<AdminQuizAttemptSummaryResponse>> getTestAttempts(
            @PathVariable UUID testId,
            @RequestParam(required = false, defaultValue = "ALL") String status,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(quizReviewService.listAttemptsForTest(testId, status, groupId, search));
    }

    @GetMapping("/attempts/{attemptId}/review")
    public ResponseEntity<AdminQuizAttemptReviewResponse> getAttemptReview(@PathVariable UUID attemptId) {
        return ResponseEntity.ok(quizReviewService.getAttemptReview(attemptId));
    }

    @PutMapping("/attempts/{attemptId}/review")
    public ResponseEntity<AdminQuizAttemptReviewResponse> reviewAttempt(
            @PathVariable UUID attemptId,
            @Valid @RequestBody QuizReviewUpdateRequest request,
            @AuthenticationPrincipal User reviewer) {
        return ResponseEntity.ok(quizReviewService.reviewAttempt(attemptId, request, reviewer));
    }

    @GetMapping("/tests/{testId}/attempt-grants")
    public ResponseEntity<List<TestStudentAttemptGrantResponse>> getAttemptGrants(@PathVariable UUID testId) {
        return ResponseEntity.ok(quizReviewService.listAttemptGrants(testId));
    }

    @PostMapping("/tests/{testId}/students/{studentId}/grant-attempt")
    public ResponseEntity<TestStudentAttemptGrantResponse> grantExtraAttempt(
            @PathVariable UUID testId,
            @PathVariable UUID studentId,
            @RequestBody(required = false) GrantAttemptRequest request,
            @AuthenticationPrincipal User admin) {
        return ResponseEntity.ok(quizReviewService.grantExtraAttempt(testId, studentId, request, admin));
    }
}
