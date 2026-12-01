package com.arcx.ctfplatform.students.repository.lab;

import java.util.Optional;
import java.util.UUID;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.students.entity.lab.LabScore;

@Repository
public interface LabScoreRepository extends JpaRepository<LabScore, UUID> {
    Optional<LabScore> findByStudentId(UUID studentId);
    List<LabScore> findAllByStudentIdIn(java.util.Collection<UUID> studentIds);

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM LabScore ls")
    int deleteAllScores();

    @org.springframework.data.jpa.repository.Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM LabScore ls WHERE ls.student.id IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") java.util.Collection<UUID> studentIds);
}
