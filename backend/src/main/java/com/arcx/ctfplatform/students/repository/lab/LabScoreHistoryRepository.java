package com.arcx.ctfplatform.students.repository.lab;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.students.entity.lab.LabScoreHistory;

@Repository
public interface LabScoreHistoryRepository extends JpaRepository<LabScoreHistory, UUID> {

    @org.springframework.data.jpa.repository.Query("""
            SELECT h FROM LabScoreHistory h
            WHERE (:fromTime IS NULL OR h.createdAt >= :fromTime)
              AND (:toTime IS NULL OR h.createdAt <= :toTime)
            ORDER BY h.createdAt DESC
            """)
    java.util.List<LabScoreHistory> findForReport(
            @org.springframework.data.repository.query.Param("fromTime") java.time.Instant fromTime,
            @org.springframework.data.repository.query.Param("toTime") java.time.Instant toTime,
            org.springframework.data.domain.Pageable pageable
    );

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM LabScoreHistory h")
    int deleteAllHistory();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM LabScoreHistory h WHERE h.student.id IN :studentIds")
    int deleteByStudentIdIn(@org.springframework.data.repository.query.Param("studentIds") java.util.Collection<UUID> studentIds);
}
