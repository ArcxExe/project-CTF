package com.arcx.ctfplatform.lottery.repository;

import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LotterySpinRepository extends JpaRepository<LotterySpin, UUID> {

    Optional<LotterySpin> findFirstByStudentIdAndStatusOrderByCreatedAtDesc(UUID studentId, LotterySpinStatus status);

    List<LotterySpin> findAllByStudentIdOrderByCreatedAtDesc(UUID studentId, Pageable pageable);

    List<LotterySpin> findAllByOrderByCreatedAtDesc(Pageable pageable);

    List<LotterySpin> findAllByStatusAndTargetDeadlineAtBefore(LotterySpinStatus status, Instant cutoff);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM LotterySpin ls")
    int deleteAllSpins();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM LotterySpin ls WHERE ls.studentId IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);
}
