package com.arcx.ctfplatform.academic.schedule.repository;

import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSessionMaterial;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSessionMaterialId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface ScheduleSessionMaterialRepository extends JpaRepository<ScheduleSessionMaterial, ScheduleSessionMaterialId> {

    @Query("""
            SELECT sm FROM ScheduleSessionMaterial sm
            JOIN FETCH sm.material m
            LEFT JOIN FETCH m.academicFlow
            LEFT JOIN FETCH m.academicGroup
            WHERE sm.sessionId IN :sessionIds
            ORDER BY sm.sortOrder ASC
            """)
    List<ScheduleSessionMaterial> findBySessionIdInWithMaterial(@Param("sessionIds") Collection<UUID> sessionIds);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM ScheduleSessionMaterial sm WHERE sm.sessionId = :sessionId")
    void deleteBySessionId(@Param("sessionId") UUID sessionId);
}
