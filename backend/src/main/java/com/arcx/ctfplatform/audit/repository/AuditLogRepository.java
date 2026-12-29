package com.arcx.ctfplatform.audit.repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.audit.entity.AuditLog;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID>, JpaSpecificationExecutor<AuditLog> {

    @Query("SELECT DISTINCT a.actionType FROM AuditLog a ORDER BY a.actionType ASC")
    List<String> findDistinctActionTypes();

    @Query("""
            SELECT a FROM AuditLog a
            WHERE a.actionType = :actionType
              AND (:fromTime IS NULL OR a.timestamp >= :fromTime)
              AND (:toTime IS NULL OR a.timestamp <= :toTime)
            ORDER BY a.timestamp DESC
            """)
    List<AuditLog> findByActionTypeForReport(
            @Param("actionType") String actionType,
            @Param("fromTime") Instant fromTime,
            @Param("toTime") Instant toTime,
            org.springframework.data.domain.Pageable pageable
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM AuditLog a WHERE a.timestamp < :cutoff")
    int deleteByTimestampBefore(@Param("cutoff") Instant cutoff);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM AuditLog a")
    int deleteAllLogs();
}
