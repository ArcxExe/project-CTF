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

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudentLabHistory h")
    int deleteAllHistory();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudentLabHistory h WHERE h.student.id IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);
}
