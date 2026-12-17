package com.arcx.ctfplatform.support.repository;

import com.arcx.ctfplatform.support.entity.AiChatMessage;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface AiChatMessageRepository extends JpaRepository<AiChatMessage, UUID> {

    List<AiChatMessage> findByUserIdAndClearedAtIsNullOrderByCreatedAtAsc(UUID userId);

    List<AiChatMessage> findByUserIdAndClearedAtIsNullOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    long countByUserIdAndRoleAndCreatedAtGreaterThanEqual(UUID userId, AiChatRole role, Instant since);

    long countByRoleAndCreatedAtGreaterThanEqual(AiChatRole role, Instant since);

    long countByRole(AiChatRole role);

    @Query("select count(distinct m.userId) from AiChatMessage m where m.role = :role and m.createdAt >= :since")
    long countDistinctUsersByRoleAndCreatedAtGreaterThanEqual(@Param("role") AiChatRole role,
                                                              @Param("since") Instant since);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update AiChatMessage m set m.clearedAt = :clearedAt where m.userId = :userId and m.clearedAt is null")
    int softClearActiveByUserId(@Param("userId") UUID userId, @Param("clearedAt") Instant clearedAt);
}
