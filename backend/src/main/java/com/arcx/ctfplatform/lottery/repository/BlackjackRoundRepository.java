package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BlackjackRoundRepository extends JpaRepository<BlackjackRound, UUID> {
    boolean existsByStudentIdAndFinishedAtIsNull(UUID studentId);
    Optional<BlackjackRound> findByStudentIdAndFinishedAtIsNull(UUID studentId);
    List<BlackjackRound> findTop30ByStudentIdOrderByCreatedAtDesc(UUID studentId);
    List<BlackjackRound> findTop100ByOrderByCreatedAtDesc();

    @Query("select r.studentId from BlackjackRound r where r.finishedAt is null and r.deadline <= ?1")
    List<UUID> expiredStudents(Instant now);

    @Modifying
    @Query("delete from BlackjackRound r where r.studentId in ?1")
    void deleteForStudents(Collection<UUID> ids);
}
