package com.arcx.ctfplatform.tests.controller;

import com.arcx.ctfplatform.tests.dto.QuizOptionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizOptionRequest;
import com.arcx.ctfplatform.tests.dto.QuizOptionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionAdminResponse;
import com.arcx.ctfplatform.tests.dto.QuizQuestionRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionUpdateRequest;
import com.arcx.ctfplatform.tests.dto.QuizQuestionWithOptionsAdminResponse;
import com.arcx.ctfplatform.tests.service.QuizService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/quizzes")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminQuizController {

    private final QuizService quizService;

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
}
