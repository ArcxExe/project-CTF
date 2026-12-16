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
    List<BlackjackRound> findTop100ByFinishedAtIsNullOrFinishedAtAfterOrderByCreatedAtDesc(Instant cutoff);
    List<BlackjackRound> findAllByFinishedAtIsNotNull();

    @Query(value = "SELECT cleared_at FROM blackjack_history_clears WHERE user_id = ?1 AND admin_view = ?2",
            nativeQuery = true)
    Optional<Instant> historyCutoff(UUID userId, boolean adminView);

    @Modifying(flushAutomatically = true)
    @Query(value = """
            INSERT INTO blackjack_history_clears (user_id, admin_view, cleared_at) VALUES (?1, ?2, ?3)
            ON CONFLICT (user_id, admin_view) DO UPDATE
            SET cleared_at = GREATEST(blackjack_history_clears.cleared_at, EXCLUDED.cleared_at)
            """, nativeQuery = true)
    void clearHistory(UUID userId, boolean adminView, Instant now);

    @Query("select r.studentId from BlackjackRound r where r.finishedAt is null and r.deadline <= ?1")
    List<UUID> expiredStudents(Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from BlackjackRound r")
    void deleteAllRounds();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from BlackjackRound r where r.studentId in ?1")
    void deleteForStudents(Collection<UUID> ids);
}
