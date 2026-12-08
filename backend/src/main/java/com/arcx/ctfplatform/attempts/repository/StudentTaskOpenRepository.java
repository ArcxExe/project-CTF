package com.arcx.ctfplatform.attempts.repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.attempts.entity.StudentTaskOpen;

@Repository
public interface StudentTaskOpenRepository extends JpaRepository<StudentTaskOpen, UUID> {

    @Modifying
    @Query(
            value = "INSERT INTO student_task_opens (id, student_id, task_id, first_opened_at) "
                    + "VALUES (:id, :studentId, :taskId, :openedAt) "
                    + "ON CONFLICT (student_id, task_id) DO NOTHING",
            nativeQuery = true
    )
    int recordFirstOpenIfAbsent(
            @Param("id") UUID id,
            @Param("studentId") UUID studentId,
            @Param("taskId") UUID taskId,
            @Param("openedAt") Instant openedAt
    );

    List<StudentTaskOpen> findAllByStudentIdIn(List<UUID> studentIds);

    @Modifying
    @Query("DELETE FROM StudentTaskOpen o")
    int deleteAllTaskOpens();

    @Modifying
    @Query("DELETE FROM StudentTaskOpen o WHERE o.studentId IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") List<UUID> studentIds);
}
