package com.arcx.ctfplatform.tests.controller;

import com.arcx.ctfplatform.tests.dto.OptionForStudentDTO;
import com.arcx.ctfplatform.tests.dto.QuestionAnswerDTO;
import com.arcx.ctfplatform.tests.dto.QuestionForStudentDTO;
import com.arcx.ctfplatform.tests.dto.QuizAttemptResponse;
import com.arcx.ctfplatform.tests.dto.StudentQuizReviewResponse;
import com.arcx.ctfplatform.tests.service.QuizReviewService;
import com.arcx.ctfplatform.tests.service.QuizService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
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
@RequestMapping("/api/quizzes")
@Validated
@RequiredArgsConstructor
public class QuizController {

    private final QuizService quizService;
    private final QuizReviewService quizReviewService;

    @PostMapping("/{quizId}/start")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<QuizAttemptResponse> startQuiz(
            @PathVariable UUID quizId,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(QuizAttemptResponse.from(quizService.startQuiz(quizId, user.getId())));
    }

    @GetMapping("/attempts")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<List<QuizAttemptResponse>> getStudentAttempts(@AuthenticationPrincipal User user) {
        List<QuizAttemptResponse> responses = quizService.getStudentAttempts(user.getId()).stream()
                .map(QuizAttemptResponse::from)
                .toList();
        return ResponseEntity.ok(responses);
    }

    @PutMapping("/{quizId}/draft")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<QuizAttemptResponse> saveDraftAnswers(
            @PathVariable UUID quizId,
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) @Size(max = 500) List<@Valid QuestionAnswerDTO> answers) {
        return ResponseEntity.ok(QuizAttemptResponse.from(quizService.saveDraftAnswers(quizId, user.getId(), answers)));
    }

    @PostMapping("/{quizId}/submit")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<QuizAttemptResponse> submitAnswers(
            @PathVariable UUID quizId,
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) @Size(max = 500) List<@Valid QuestionAnswerDTO> answers) {
        return ResponseEntity.ok(QuizAttemptResponse.from(quizService.submitAnswers(quizId, user.getId(), answers)));
    }

    @GetMapping("/{quizId}/my-review")
    @PreAuthorize("hasRole('STUDENT')")
    public ResponseEntity<StudentQuizReviewResponse> getMyReview(
            @PathVariable UUID quizId,
            @RequestParam(required = false) UUID attemptId,
            @AuthenticationPrincipal User user) {
        return ResponseEntity.ok(quizReviewService.getStudentReview(quizId, user.getId(), attemptId));
    }

    @GetMapping("/{quizId}/questions")
    @PreAuthorize("hasAnyRole('STUDENT', 'INSTRUCTOR', 'ADMIN')")
    public ResponseEntity<List<QuestionForStudentDTO>> getTestQuestions(
            @PathVariable UUID quizId,
            @AuthenticationPrincipal User user) {
        List<Map<String, Object>> data = quizService.getQuestionsForCaller(quizId, user);

        List<QuestionForStudentDTO> response = data.stream().map(map -> {
            var q = (com.arcx.ctfplatform.tests.entity.QuizQuestion) map.get("question");
            @SuppressWarnings("unchecked")
            var opts = (List<com.arcx.ctfplatform.tests.entity.QuizOption>) map.get("options");

            List<OptionForStudentDTO> studentOpts = opts.stream().map(o ->
                    new OptionForStudentDTO(o.getId(), o.getQuestionId(), o.getOptionText(), null)
            ).toList();

            return new QuestionForStudentDTO(
                    q.getId(),
                    q.getTestId(),
                    q.getType(),
                    q.getText(),
                    q.getDescription(),
                    q.getPoints(),
                    q.getOrdering(),
                    studentOpts
            );
        }).toList();

        return ResponseEntity.ok(response);
    }

    public ResponseEntity<List<QuestionForStudentDTO>> getTestQuestions(UUID quizId) {
        return getTestQuestions(quizId, null);
    }
}
