package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.entity.CrashRound;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import org.springframework.data.jpa.repository.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public interface CrashRoundRepository extends JpaRepository<CrashRound, UUID>, JpaSpecificationExecutor<CrashRound> {
    // Skip the per-flight rules and hidden crash point when building the leaderboard.
    record Rating(UUID studentId, LotteryStakeSource stakeSource, BigDecimal delta, List<LotteryAllocation> transfers) {}
    List<Rating> findAllByFinishedAtIsNotNull();

    @Query("""
            select new com.arcx.ctfplatform.lottery.dto.AdminHistory$Player(s.id,
                trim(concat(s.lastName, ' ', s.firstName, ' ', coalesce(s.middleName, ''))), g.id, g.name)
            from Student s left join s.academicGroup g
            where exists (select 1 from CrashRound r where r.studentId = s.id and r.finishedAt is not null)
            """)
    List<AdminHistory.Player> historyPlayers();

    boolean existsByStudentIdAndFinishedAtIsNull(UUID studentId);
    @Query("""
            select count(r) > 0 from CrashRound r, Student s
            where r.id = ?1 and r.studentId = s.id and s.userId = ?2
            and r.finishedAt is null and r.deadline > ?3
            """)
    boolean flying(UUID id, UUID userId, Instant now);
    Optional<CrashRound> findByStudentIdAndFinishedAtIsNull(UUID studentId);
    List<CrashRound> findTop30ByStudentIdOrderByCreatedAtDesc(UUID studentId);

    @Query("select r.createdAt from CrashRound r where r.studentId = ?1 and r.createdAt > ?2 order by r.createdAt desc")
    List<Instant> recentLaunches(UUID studentId, Instant since, org.springframework.data.domain.Pageable page);

    @Query("select r.studentId from CrashRound r where r.finishedAt is null and r.deadline <= ?1")
    List<UUID> due(Instant now);

    @Modifying(flushAutomatically = true)
    @Query("delete from CrashRound r where r.studentId in ?1")
    void deleteForStudents(Collection<UUID> ids);
}
