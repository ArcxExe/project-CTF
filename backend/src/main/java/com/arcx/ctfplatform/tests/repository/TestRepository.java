package com.arcx.ctfplatform.tests.repository;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;

@Repository
public interface TestRepository extends JpaRepository<Test, UUID> {
    List<Test> findAllByStatus(TestStatus status);

    List<Test> findAllByType(com.arcx.ctfplatform.tests.entity.TestType type);

    List<Test> findAllByTypeAndStatus(com.arcx.ctfplatform.tests.entity.TestType type, TestStatus status);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM quiz_attempts WHERE quiz_id = :testId", nativeQuery = true)
    void deleteQuizAttemptsByTestId(@org.springframework.data.repository.query.Param("testId") UUID testId);

    @Query(value = "SELECT test_id, task_id FROM test_tasks", nativeQuery = true)
    List<Object[]> findAllTestTaskIds();

    @Query(value = "SELECT test_id, flow_id FROM test_flows", nativeQuery = true)
    List<Object[]> findAllTestFlowIds();

    @Query(value = "SELECT test_id, group_id FROM test_groups", nativeQuery = true)
    List<Object[]> findAllTestGroupIds();
}

