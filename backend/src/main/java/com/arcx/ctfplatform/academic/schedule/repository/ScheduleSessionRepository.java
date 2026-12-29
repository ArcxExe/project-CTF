package com.arcx.ctfplatform.academic.schedule.repository;

import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ScheduleSessionRepository extends JpaRepository<ScheduleSession, UUID> {

    @Query("""
            SELECT s FROM ScheduleSession s
            LEFT JOIN FETCH s.academicGroup g
            LEFT JOIN FETCH g.academicFlow
            LEFT JOIN FETCH s.academicFlow
            WHERE (:groupId IS NULL OR g.id = :groupId)
              AND (:flowId IS NULL OR s.academicFlow.id = :flowId OR g.academicFlow.id = :flowId)
              AND (:sessionType IS NULL OR s.sessionType = :sessionType)
            ORDER BY s.startsAt ASC
            """)
    List<ScheduleSession> findForAdmin(
            @Param("groupId") UUID groupId,
            @Param("flowId") UUID flowId,
            @Param("sessionType") SessionType sessionType
    );

    @Query("""
            SELECT s FROM ScheduleSession s
            LEFT JOIN FETCH s.academicGroup g
            LEFT JOIN FETCH g.academicFlow
            LEFT JOIN FETCH s.academicFlow
            WHERE s.id = :id
            """)
    Optional<ScheduleSession> findByIdWithTargets(@Param("id") UUID id);

    @Query("""
            SELECT s FROM ScheduleSession s
            LEFT JOIN FETCH s.academicGroup g
            LEFT JOIN FETCH g.academicFlow
            LEFT JOIN FETCH s.academicFlow
            WHERE (
                (:groupId IS NOT NULL AND s.scope = com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope.GROUP AND g.id = :groupId)
                OR (:flowId IS NOT NULL AND s.scope = com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope.STREAM AND s.academicFlow.id = :flowId)
            )
            ORDER BY s.startsAt ASC
            """)
    List<ScheduleSession> findVisibleForStudent(
            @Param("groupId") UUID groupId,
            @Param("flowId") UUID flowId
    );

    @Query("""
            SELECT s FROM ScheduleSession s
            LEFT JOIN FETCH s.academicGroup g
            LEFT JOIN FETCH s.academicFlow
            WHERE (
                (:groupId IS NOT NULL AND s.scope = com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope.GROUP AND g.id = :groupId)
                OR (:flowId IS NOT NULL AND s.scope = com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope.STREAM AND s.academicFlow.id = :flowId)
            )
              AND s.endsAt >= :now
            ORDER BY s.startsAt ASC
            """)
    List<ScheduleSession> findCurrentAndUpcomingForStudent(
            @Param("groupId") UUID groupId,
            @Param("flowId") UUID flowId,
            @Param("now") Instant now
    );
}
