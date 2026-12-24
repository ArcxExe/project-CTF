package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.entity.RouletteSpin;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RouletteSpinRepository extends JpaRepository<RouletteSpin, UUID>, JpaSpecificationExecutor<RouletteSpin> {
    @Query("""
            select new com.arcx.ctfplatform.lottery.dto.AdminHistory$Player(s.id,
                trim(concat(s.lastName, ' ', s.firstName, ' ', coalesce(s.middleName, ''))), g.id, g.name)
            from Student s left join s.academicGroup g
            where exists (select 1 from RouletteSpin r where r.studentId = s.id and r.createdAt > ?1)
            """)
    List<AdminHistory.Player> historyPlayers(Instant cutoff);

    List<RouletteSpin> findTop30ByStudentIdOrderByCreatedAtDesc(UUID studentId);

    boolean existsByStudentIdAndRemainingGreaterThan(UUID studentId, BigDecimal amount);

    @Query(value = "SELECT cleared_at FROM roulette_history_clears WHERE user_id = ?1 AND admin_view = ?2",
            nativeQuery = true)
    Optional<Instant> historyCutoff(UUID userId, boolean adminView);

    @Modifying(flushAutomatically = true)
    @Query(value = """
            INSERT INTO roulette_history_clears (user_id, admin_view, cleared_at) VALUES (?1, ?2, ?3)
            ON CONFLICT (user_id, admin_view) DO UPDATE
            SET cleared_at = GREATEST(roulette_history_clears.cleared_at, EXCLUDED.cleared_at)
            """, nativeQuery = true)
    void clearHistory(UUID userId, boolean adminView, Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from RouletteSpin r")
    void deleteAllSpins();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from RouletteSpin r where r.studentId in ?1")
    void deleteForStudents(java.util.Collection<UUID> ids);
}
