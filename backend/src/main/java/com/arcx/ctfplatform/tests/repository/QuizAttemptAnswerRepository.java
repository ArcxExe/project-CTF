package com.arcx.ctfplatform.tests.repository;

import com.arcx.ctfplatform.tests.entity.QuizAttemptAnswer;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface QuizAttemptAnswerRepository extends JpaRepository<QuizAttemptAnswer, UUID> {
    List<QuizAttemptAnswer> findAllByAttemptId(UUID attemptId);
    List<QuizAttemptAnswer> findAllByAttemptIdIn(Collection<UUID> attemptIds);
    boolean existsByQuestionId(UUID questionId);
}
