package com.arcx.ctfplatform.modifiers.repository;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import java.util.UUID;
import java.util.List;

public interface ScoreAdjustmentRepository extends JpaRepository<ScoreAdjustment, UUID>, JpaSpecificationExecutor<ScoreAdjustment> {
    List<ScoreAdjustment> findAllByStudentId(UUID studentId);
    List<ScoreAdjustment> findAllByStudentIdOrderByCreatedAtDesc(UUID studentId);

    @Query("""
            SELECT s FROM ScoreAdjustment s
            WHERE (:fromTime IS NULL OR s.createdAt >= :fromTime)
              AND (:toTime IS NULL OR s.createdAt <= :toTime)
            ORDER BY s.createdAt DESC
            """)
    List<ScoreAdjustment> findForReport(
            @org.springframework.data.repository.query.Param("fromTime") java.time.Instant fromTime,
            @org.springframework.data.repository.query.Param("toTime") java.time.Instant toTime,
            org.springframework.data.domain.Pageable pageable
    );

    @Query("""
            select new com.arcx.ctfplatform.lottery.dto.AdminHistory$Player(s.id,
                trim(concat(s.lastName, ' ', s.firstName, ' ', coalesce(s.middleName, ''))), g.id, g.name)
            from Student s left join s.academicGroup g
            where exists (select 1 from ScoreAdjustment a where a.studentId = s.id)
            """)
    List<AdminHistory.Player> historyPlayers();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("UPDATE ScoreAdjustment s SET s.competitionId = null WHERE s.competitionId = :competitionId")
    int unlinkByCompetitionId(@org.springframework.data.repository.query.Param("competitionId") UUID competitionId);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM ScoreAdjustment s WHERE s.competitionId = :competitionId")
    int deleteByCompetitionId(@org.springframework.data.repository.query.Param("competitionId") UUID competitionId);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM ScoreAdjustment s")
    int deleteAllAdjustments();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query("DELETE FROM ScoreAdjustment s WHERE s.studentId IN :studentIds")
    int deleteByStudentIdIn(@org.springframework.data.repository.query.Param("studentIds") java.util.Collection<UUID> studentIds);
}
