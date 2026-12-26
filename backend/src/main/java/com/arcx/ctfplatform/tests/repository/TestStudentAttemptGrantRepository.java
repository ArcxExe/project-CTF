package com.arcx.ctfplatform.tests.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.tests.entity.TestStudentAttemptGrant;

@Repository
public interface TestStudentAttemptGrantRepository extends JpaRepository<TestStudentAttemptGrant, UUID> {
    Optional<TestStudentAttemptGrant> findByTestIdAndStudentId(UUID testId, UUID studentId);

    List<TestStudentAttemptGrant> findAllByTestId(UUID testId);

    List<TestStudentAttemptGrant> findAllByStudentId(UUID studentId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM TestStudentAttemptGrant g")
    int deleteAllGrants();

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM TestStudentAttemptGrant g WHERE g.studentId IN :studentIds")
    int deleteByStudentIdIn(@Param("studentIds") Collection<UUID> studentIds);
}
