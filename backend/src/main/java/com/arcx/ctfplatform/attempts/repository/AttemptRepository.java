package com.arcx.ctfplatform.attempts.repository;

import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.dto.AttemptHistoryResponse;

@Repository
public interface AttemptRepository extends JpaRepository<Attempt, UUID> {
    boolean existsByTaskIdAndStudentIdAndIsCorrect(UUID taskId, UUID studentId, boolean isCorrect);
    boolean existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(UUID taskId, UUID studentId, UUID competitionId, boolean isCorrect);
    boolean existsByTaskIdAndStudentIdAndCompetitionIdIsNullAndIsCorrect(UUID taskId, UUID studentId, boolean isCorrect);
    java.util.List<Attempt> findAllByStudentId(UUID studentId);
    boolean existsByTaskIdAndIsCorrectTrue(UUID taskId);
    boolean existsByTaskIdAndCompetitionIdAndIsCorrectTrue(UUID taskId, UUID competitionId);
    boolean existsByTaskIdAndCompetitionIdIsNullAndIsCorrectTrue(UUID taskId);
    long countByTaskIdAndIsCorrect(UUID taskId, boolean isCorrect);
    long countByTaskIdAndCompetitionIdAndIsCorrect(UUID taskId, UUID competitionId, boolean isCorrect);
    long countByTaskIdAndCompetitionIdIsNullAndIsCorrect(UUID taskId, boolean isCorrect);
    long countByTaskIdAndSubmittedAtBefore(UUID taskId, java.time.Instant submittedAt);
    long countByTaskIdAndIsCorrectTrueAndSubmittedAtBefore(UUID taskId, java.time.Instant submittedAt);
    long countByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfter(UUID taskId, UUID studentId, java.time.Instant submittedAt);

    @org.springframework.data.jpa.repository.Query(
        "SELECT COUNT(DISTINCT a.taskId) FROM Attempt a WHERE a.isCorrect = true"
    )
    long countDistinctSolvedTasks();
    java.util.List<Attempt> findAllByTaskIdAndStudentIdAndIsCorrectFalseAndSubmittedAtAfterOrderBySubmittedAtAsc(
        UUID taskId, UUID studentId, java.time.Instant submittedAt
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT a.taskId, COUNT(a) FROM Attempt a WHERE a.isCorrect = true AND a.taskId IN :taskIds GROUP BY a.taskId"
    )
    java.util.List<Object[]> countCorrectAttemptsByTaskIdIn(
        @org.springframework.data.repository.query.Param("taskIds") java.util.Collection<UUID> taskIds
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT a.competitionId, a.taskId, COUNT(a) FROM Attempt a WHERE a.isCorrect = true AND a.taskId IN :taskIds GROUP BY a.competitionId, a.taskId"
    )
    java.util.List<Object[]> countCorrectAttemptsByCompetitionIdAndTaskIdIn(
        @org.springframework.data.repository.query.Param("taskIds") java.util.Collection<UUID> taskIds
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT COUNT(a) FROM Attempt a LEFT JOIN Competition c ON a.competitionId = c.id " +
        "WHERE a.taskId = :taskId AND a.isCorrect = true AND (c.id IS NULL OR c.testMode = false)"
    )
    long countRatedCorrectAttemptsByTaskId(
        @org.springframework.data.repository.query.Param("taskId") UUID taskId
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT new com.arcx.ctfplatform.attempts.dto.AttemptHistoryResponse(" +
        "a.id, a.taskId, c.title, a.isCorrect, a.scoreAwarded, a.submittedAt, a.competitionId, COALESCE(comp.testMode, false), comp.title) " +
        "FROM Attempt a JOIN CtfTask c ON a.taskId = c.id LEFT JOIN Competition comp ON a.competitionId = comp.id " +
        "WHERE a.studentId = :studentId " +
        "ORDER BY a.submittedAt DESC"
    )
    java.util.List<AttemptHistoryResponse> findHistoryByStudentId(
        @org.springframework.data.repository.query.Param("studentId") UUID studentId
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT new com.arcx.ctfplatform.attempts.dto.AttemptHistoryResponse(" +
        "a.id, a.taskId, c.title, a.isCorrect, a.scoreAwarded, a.submittedAt, a.competitionId, COALESCE(comp.testMode, false), comp.title) " +
        "FROM Attempt a JOIN CtfTask c ON a.taskId = c.id LEFT JOIN Competition comp ON a.competitionId = comp.id " +
        "WHERE a.studentId = :studentId AND a.taskId = :taskId " +
        "ORDER BY a.submittedAt DESC"
    )
    java.util.List<AttemptHistoryResponse> findHistoryByStudentIdAndTaskId(
        @org.springframework.data.repository.query.Param("studentId") UUID studentId,
        @org.springframework.data.repository.query.Param("taskId") UUID taskId
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT a FROM Attempt a " +
        "WHERE (:taskId IS NULL OR a.taskId = :taskId) " +
        "AND (:studentId IS NULL OR a.studentId = :studentId) " +
        "AND (:correct IS NULL OR a.isCorrect = :correct) " +
        "AND (:competitionId IS NULL OR a.competitionId = :competitionId) " +
        "AND (:fromTime IS NULL OR a.submittedAt >= :fromTime) " +
        "AND (:toTime IS NULL OR a.submittedAt <= :toTime) " +
        "ORDER BY a.submittedAt DESC"
    )
    java.util.List<Attempt> findForSolutionsReport(
        @org.springframework.data.repository.query.Param("taskId") UUID taskId,
        @org.springframework.data.repository.query.Param("studentId") UUID studentId,
        @org.springframework.data.repository.query.Param("correct") Boolean correct,
        @org.springframework.data.repository.query.Param("competitionId") UUID competitionId,
        @org.springframework.data.repository.query.Param("fromTime") java.time.Instant fromTime,
        @org.springframework.data.repository.query.Param("toTime") java.time.Instant toTime,
        org.springframework.data.domain.Pageable pageable
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT a FROM Attempt a WHERE a.filePath IS NOT NULL AND a.filePath <> '' ORDER BY a.submittedAt DESC"
    )
    java.util.List<Attempt> findFileAttempts(org.springframework.data.domain.Pageable pageable);

    @org.springframework.data.jpa.repository.Query(
        "SELECT a.id, a.taskId, c.title, a.competitionId, comp.title, a.submittedFlag, a.isCorrect, a.scoreAwarded, a.submittedAt, c.category " +
        "FROM Attempt a JOIN CtfTask c ON a.taskId = c.id LEFT JOIN Competition comp ON a.competitionId = comp.id " +
        "WHERE a.studentId = :studentId " +
        "AND (:taskId IS NULL OR a.taskId = :taskId) " +
        "AND (:isCorrect IS NULL OR a.isCorrect = :isCorrect) " +
        "ORDER BY a.submittedAt DESC"
    )
    java.util.List<Object[]> findAdminAttemptsByStudentId(
        @org.springframework.data.repository.query.Param("studentId") UUID studentId,
        @org.springframework.data.repository.query.Param("taskId") UUID taskId,
        @org.springframework.data.repository.query.Param("isCorrect") Boolean isCorrect,
        org.springframework.data.domain.Pageable pageable
    );

    @org.springframework.data.jpa.repository.Query(
        "SELECT a.taskId, a.submittedFlag FROM Attempt a " +
        "WHERE a.studentId <> :studentId " +
        "AND a.isCorrect = false " +
        "AND a.taskId IN :taskIds " +
        "AND a.submittedFlag IN :wrongFlags " +
        "GROUP BY a.taskId, a.submittedFlag"
    )
    java.util.List<Object[]> findSharedWrongFlags(
        @org.springframework.data.repository.query.Param("studentId") UUID studentId,
        @org.springframework.data.repository.query.Param("taskIds") java.util.Collection<UUID> taskIds,
        @org.springframework.data.repository.query.Param("wrongFlags") java.util.Collection<String> wrongFlags
    );

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM Attempt a")
    int deleteAllAttempts();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM Attempt a WHERE a.studentId IN :studentIds")
    int deleteByStudentIdIn(@org.springframework.data.repository.query.Param("studentIds") java.util.Collection<UUID> studentIds);

    @org.springframework.data.jpa.repository.Query("SELECT a.filePath FROM Attempt a WHERE a.filePath IS NOT NULL")
    java.util.List<String> findAllFilePaths();

    @org.springframework.data.jpa.repository.Query("SELECT a.filePath FROM Attempt a WHERE a.filePath IS NOT NULL AND a.studentId IN :studentIds")
    java.util.List<String> findFilePathsByStudentIdIn(@org.springframework.data.repository.query.Param("studentIds") java.util.Collection<UUID> studentIds);

    @org.springframework.data.jpa.repository.Query("SELECT a.filePath FROM Attempt a WHERE a.filePath IS NOT NULL AND a.competitionId = :competitionId")
    java.util.List<String> findFilePathsByCompetitionId(@org.springframework.data.repository.query.Param("competitionId") UUID competitionId);

    @org.springframework.data.jpa.repository.Query("SELECT a.filePath FROM Attempt a WHERE a.filePath IS NOT NULL AND a.competitionId IS NULL AND a.taskId IN :taskIds")
    java.util.List<String> findFilePathsByCompetitionIdIsNullAndTaskIdIn(@org.springframework.data.repository.query.Param("taskIds") java.util.Collection<UUID> taskIds);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM Attempt a WHERE a.competitionId = :competitionId")
    int deleteByCompetitionId(@org.springframework.data.repository.query.Param("competitionId") UUID competitionId);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM Attempt a WHERE a.competitionId IS NULL AND a.taskId IN :taskIds")
    int deleteByCompetitionIdIsNullAndTaskIdIn(@org.springframework.data.repository.query.Param("taskIds") java.util.Collection<UUID> taskIds);
}
