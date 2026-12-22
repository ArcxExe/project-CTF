package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.entity.SlotRound;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import java.math.BigDecimal;
import java.time.Instant;
import org.springframework.data.jpa.repository.*;
import java.util.*;

public interface SlotRoundRepository extends JpaRepository<SlotRound, UUID>, JpaSpecificationExecutor<SlotRound> {
    record Rating(UUID studentId, LotteryStakeSource stakeSource, BigDecimal delta, List<LotteryAllocation> transfers) {}
    List<Rating> findAllByFinishedAtIsNotNull();

    List<SlotRound> findTop30ByStudentIdOrderByCreatedAtDesc(UUID studentId);

    @Query("""
            select new com.arcx.ctfplatform.lottery.dto.AdminHistory$Player(s.id,
                trim(concat(s.lastName, ' ', s.firstName, ' ', coalesce(s.middleName, ''))), g.id, g.name)
            from Student s left join s.academicGroup g
            where exists (select 1 from SlotRound r where r.studentId = s.id and r.createdAt > ?1)
            """)
    List<AdminHistory.Player> historyPlayers(Instant cutoff);

    @Query(value = "SELECT cleared_at FROM slot_history_clears WHERE user_id = ?1 AND admin_view = ?2",
            nativeQuery = true)
    Optional<Instant> historyCutoff(UUID userId, boolean adminView);

    @Modifying(flushAutomatically = true)
    @Query(value = """
            INSERT INTO slot_history_clears (user_id, admin_view, cleared_at) VALUES (?1, ?2, ?3)
            ON CONFLICT (user_id, admin_view) DO UPDATE
            SET cleared_at = GREATEST(slot_history_clears.cleared_at, EXCLUDED.cleared_at)
            """, nativeQuery = true)
    void clearHistory(UUID userId, boolean adminView, Instant now);

    @Modifying(flushAutomatically = true)
    @Query("delete from SlotRound r where r.studentId in ?1")
    void deleteForStudents(Collection<UUID> ids);
}
