package com.arcx.ctfplatform.competitions.repository;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;

@Repository
public interface CompetitionRepository extends JpaRepository<Competition, UUID> {
    List<Competition> findAllByStatus(CompetitionStatus status);

    @Query(value = "SELECT competition_id, task_id FROM competition_tasks", nativeQuery = true)
    List<Object[]> findAllCompetitionTaskIds();

    @Query(value = "SELECT ct.competition_id, ct.task_id, COALESCE(t.pool, 'MAIN') FROM competition_tasks ct JOIN ctf_tasks t ON t.id = ct.task_id", nativeQuery = true)
    List<Object[]> findAllCompetitionTaskPools();

    @Query(value = "SELECT competition_id, flow_id FROM competition_flows", nativeQuery = true)
    List<Object[]> findAllCompetitionFlowIds();

    @Query(value = "SELECT competition_id, group_id FROM competition_groups", nativeQuery = true)
    List<Object[]> findAllCompetitionGroupIds();
}
