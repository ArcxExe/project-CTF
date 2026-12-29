package com.arcx.ctfplatform.students.repository.lab;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;

@Repository
public interface StudentLabHistoryRepository extends JpaRepository<StudentLabHistory, UUID> {

    List<StudentLabHistory> findAllByStudentIdOrderByCreatedAtDesc(UUID studentId);

    List<StudentLabHistory> findAllByStudentIdAndLabNumberOrderByCreatedAtDesc(UUID studentId, int labNumber);

    @Query("""
            SELECT h FROM StudentLabHistory h
            WHERE (:fromTime IS NULL OR h.createdAt >= :fromTime)
              AND (:toTime IS NULL OR h.createdAt <= :toTime)
            ORDER BY h.createdAt DESC
            """)
    List<StudentLabHistory> findForReport(
            @Param("fromTime") java.time.Instant fromTime,
            @Param("toTime") java.time.Instant toTime,
            org.springframework.data.domain.Pageable pageable
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudentLabHistory h")
    int deleteAllHistory();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudentLabHistory h WHERE h.student.id IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);
}
