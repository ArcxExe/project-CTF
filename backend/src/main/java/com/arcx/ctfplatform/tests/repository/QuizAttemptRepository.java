package com.arcx.ctfplatform.tests.repository;

import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import java.util.Optional;
import java.util.UUID;
import java.util.List;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("SELECT qa FROM QuizAttempt qa WHERE qa.id = :id")
    Optional<QuizAttempt> findByIdWithLock(@org.springframework.data.repository.query.Param("id") UUID id);

    Optional<QuizAttempt> findByQuizIdAndStudentIdAndStatus(UUID quizId, UUID studentId, QuizAttemptStatus status);
    List<QuizAttempt> findAllByQuizId(UUID quizId);
    List<QuizAttempt> findAllByQuizIdAndStatusIn(UUID quizId, java.util.Collection<QuizAttemptStatus> statuses);
    boolean existsByQuizIdAndStatusIn(UUID quizId, java.util.Collection<QuizAttemptStatus> statuses);
    List<QuizAttempt> findAllByQuizIdAndStudentId(UUID quizId, UUID studentId);
    List<QuizAttempt> findAllByStudentId(UUID studentId);
    List<QuizAttempt> findAllByStudentIdIn(java.util.Collection<UUID> studentIds);
    List<QuizAttempt> findAllByStatus(QuizAttemptStatus status);
    long countByStatus(QuizAttemptStatus status);

    @org.springframework.data.jpa.repository.Query("SELECT qa.quizId, COUNT(qa) FROM QuizAttempt qa WHERE qa.status = :status GROUP BY qa.quizId")
    List<Object[]> countGroupedByQuizIdForStatus(@org.springframework.data.repository.query.Param("status") QuizAttemptStatus status);

    @org.springframework.data.jpa.repository.Query("SELECT qa FROM QuizAttempt qa, Test t WHERE qa.quizId = t.id AND t.type = :type")
    List<QuizAttempt> findAllByTestType(@org.springframework.data.repository.query.Param("type") com.arcx.ctfplatform.tests.entity.TestType type);

    @org.springframework.data.jpa.repository.Query("SELECT qa FROM QuizAttempt qa, Test t WHERE qa.quizId = t.id AND qa.studentId = :studentId AND t.type = :type")
    List<QuizAttempt> findAllByStudentIdAndTestType(
            @org.springframework.data.repository.query.Param("studentId") UUID studentId,
            @org.springframework.data.repository.query.Param("type") com.arcx.ctfplatform.tests.entity.TestType type);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM QuizAttempt qa")
    int deleteAllQuizAttempts();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM QuizAttempt qa WHERE qa.studentId IN :studentIds")
    int deleteByStudentIdIn(@org.springframework.data.repository.query.Param("studentIds") java.util.Collection<UUID> studentIds);
}
