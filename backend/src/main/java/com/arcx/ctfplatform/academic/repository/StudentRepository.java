package com.arcx.ctfplatform.academic.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.academic.entity.Student;

@Repository
public interface StudentRepository extends JpaRepository<Student, UUID> {
    
    Optional<Student> findByStudentCode(String studentCode);

    @Query("SELECT s FROM Student s WHERE LOWER(s.studentCode) = LOWER(:code)")
    Optional<Student> findByStudentCodeIgnoreCase(@Param("code") String code);

    @Query("SELECT s FROM Student s WHERE s.tokenInfo IS NOT NULL AND LOWER(s.tokenInfo) = LOWER(:token) AND s.userId IS NULL")
    List<Student> findUnlinkedByTokenInfoIgnoreCase(@Param("token") String token);
    
    Optional<Student> findByUserId(UUID userId);

    List<Student> findAllByUserIdIn(java.util.Collection<UUID> userIds);

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE s.userId IN :userIds")
    List<Student> findAllWithAcademicGroupByUserIdIn(@Param("userIds") java.util.Collection<UUID> userIds);

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE LOWER(s.studentCode) IN :codes")
    List<Student> findAllWithAcademicGroupByStudentCodeLowerIn(@Param("codes") java.util.Collection<String> codes);

    @Query("""
           SELECT s FROM Student s LEFT JOIN s.academicGroup g
           WHERE LOWER(CONCAT(COALESCE(s.lastName, ''), ' ', COALESCE(s.firstName, ''), ' ', COALESCE(s.middleName, ''))) LIKE :pattern ESCAPE '\\'
              OR LOWER(CONCAT(COALESCE(s.firstName, ''), ' ', COALESCE(s.lastName, ''))) LIKE :pattern ESCAPE '\\'
              OR LOWER(COALESCE(s.studentCode, '')) LIKE :pattern ESCAPE '\\'
              OR LOWER(COALESCE(g.name, '')) LIKE :pattern ESCAPE '\\'
           """)
    List<Student> findMatchingForAuditSearch(@Param("pattern") String pattern);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s WHERE s.id = :id")
    Optional<Student> findByIdWithLock(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s WHERE s.userId = :userId")
    Optional<Student> findByUserIdWithLock(@Param("userId") UUID userId);

    @Query("""
           SELECT s FROM Student s
           LEFT JOIN s.academicGroup g
           LEFT JOIN g.academicFlow f
           WHERE (:firstName IS NULL OR LOWER(s.firstName) LIKE LOWER(CONCAT('%', CAST(:firstName AS string), '%')))
             AND (:lastName IS NULL OR LOWER(s.lastName) LIKE LOWER(CONCAT('%', CAST(:lastName AS string), '%')))
             AND (:studentCode IS NULL OR LOWER(s.studentCode) LIKE LOWER(CONCAT('%', CAST(:studentCode AS string), '%')))
             AND (:search IS NULL OR (
                  LOWER(CONCAT(COALESCE(s.lastName, ''), ' ', COALESCE(s.firstName, ''), ' ', COALESCE(s.middleName, ''))) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(CONCAT(COALESCE(s.firstName, ''), ' ', COALESCE(s.lastName, ''))) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(COALESCE(s.studentCode, '')) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(COALESCE(s.tokenInfo, '')) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(COALESCE(g.name, '')) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(COALESCE(f.name, '')) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
             ))
             AND (:groupId IS NULL OR g.id = :groupId)
             AND (:flowId IS NULL OR f.id = :flowId)
             AND (:status IS NULL OR s.status = :status)
           """)
    Page<Student> findByFilters(
            @Param("firstName") String firstName,
            @Param("lastName") String lastName,
            @Param("studentCode") String studentCode,
            @Param("search") String search,
            @Param("groupId") UUID groupId,
            @Param("flowId") UUID flowId,
            @Param("status") com.arcx.ctfplatform.academic.entity.StudentStatus status,
            Pageable pageable
    );

    Page<Student> findByStatus(com.arcx.ctfplatform.academic.entity.StudentStatus status, Pageable pageable);
    long countByStatus(com.arcx.ctfplatform.academic.entity.StudentStatus status);
    long countByAcademicGroupAcademicFlowId(UUID flowId);

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE s.academicGroup.id = :groupId")
    List<Student> findByAcademicGroupId(@Param("groupId") UUID groupId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s WHERE s.academicGroup.id = :groupId ORDER BY s.id ASC")
    List<Student> findByAcademicGroupIdWithLock(@Param("groupId") UUID groupId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM Student s ORDER BY s.id ASC")
    List<Student> findAllWithLock();

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE s.academicGroup.academicFlow.id = :flowId")
    List<Student> findByAcademicFlowId(@Param("flowId") UUID flowId);

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup")
    List<Student> findAllWithAcademicGroup();

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE s.id = :id")
    Optional<Student> findByIdWithAcademicGroup(@Param("id") UUID id);

    @Query("SELECT s FROM Student s LEFT JOIN FETCH s.academicGroup WHERE s.id IN :ids")
    List<Student> findAllWithAcademicGroupByIdIn(@Param("ids") java.util.Collection<UUID> ids);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM student_lab_history WHERE student_id = :studentId", nativeQuery = true)
    void deleteStudentLabHistoryByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM lab_score_history WHERE student_id = :studentId", nativeQuery = true)
    void deleteLabScoreHistoryByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM lab_scores WHERE student_id = :studentId", nativeQuery = true)
    void deleteLabScoresByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM student_labs WHERE student_id = :studentId", nativeQuery = true)
    void deleteStudentLabsByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM manual_submissions WHERE student_id = :studentId", nativeQuery = true)
    void deleteManualSubmissionsByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM quiz_attempts WHERE student_id = :studentId", nativeQuery = true)
    void deleteQuizAttemptsByStudentId(@Param("studentId") UUID studentId);

    @Modifying
    @Transactional
    @Query(value = "DELETE FROM score_adjustments WHERE student_id = :studentId", nativeQuery = true)
    void deleteScoreAdjustmentsByStudentId(@Param("studentId") UUID studentId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Student s WHERE s.id IN :studentIds")
    int deleteStudentsByIdIn(@Param("studentIds") java.util.Collection<UUID> studentIds);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Student s")
    int deleteAllStudents();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM manual_submissions", nativeQuery = true)
    int deleteAllManualSubmissions();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM manual_submissions WHERE student_id IN :studentIds", nativeQuery = true)
    int deleteManualSubmissionsByStudentIdIn(@Param("studentIds") java.util.Collection<UUID> studentIds);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Student s SET s.kt1 = 0, s.kt2 = 0, s.kt3 = 0, s.kt4 = 0, " +
           "s.kt1ManualOverride = false, s.kt2ManualOverride = false, s.kt3ManualOverride = false, s.kt4ManualOverride = false, " +
           "s.examScore = null")
    int resetAllGradebookFields();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Student s SET s.kt1 = 0, s.kt2 = 0, s.kt3 = 0, s.kt4 = 0, " +
           "s.kt1ManualOverride = false, s.kt2ManualOverride = false, s.kt3ManualOverride = false, s.kt4ManualOverride = false, " +
           "s.examScore = null WHERE s.id IN :studentIds")
    int resetGradebookFieldsByStudentIdIn(@Param("studentIds") java.util.Collection<UUID> studentIds);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "UPDATE competitions SET hidden_student_ids = '[]'::jsonb", nativeQuery = true)
    int deleteAllHiddenStudents();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "UPDATE competitions c SET hidden_student_ids = COALESCE(" +
            "(SELECT jsonb_agg(elem) FROM jsonb_array_elements_text(COALESCE(c.hidden_student_ids, '[]'::jsonb)) AS elem " +
            "WHERE elem NOT IN (SELECT CAST(id AS text) FROM students WHERE id IN (:studentIds))), '[]'::jsonb)", nativeQuery = true)
    int deleteHiddenStudentsByStudentIdIn(@Param("studentIds") java.util.Collection<UUID> studentIds);
}
