package com.arcx.ctfplatform.challenges.repository;

import com.arcx.ctfplatform.challenges.entity.CtfTaskMaterial;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CtfTaskMaterialRepository extends JpaRepository<CtfTaskMaterial, CtfTaskMaterial.Key> {

    @Query("SELECT tm FROM CtfTaskMaterial tm JOIN FETCH tm.material WHERE tm.taskId = :taskId ORDER BY tm.sortOrder ASC, tm.createdAt ASC")
    List<CtfTaskMaterial> findByTaskIdWithMaterialOrderBySortOrderAsc(@Param("taskId") UUID taskId);

    @Query("SELECT tm FROM CtfTaskMaterial tm JOIN FETCH tm.material WHERE tm.taskId IN :taskIds ORDER BY tm.taskId ASC, tm.sortOrder ASC, tm.createdAt ASC")
    List<CtfTaskMaterial> findByTaskIdInWithMaterialOrderBySortOrderAsc(@Param("taskIds") Collection<UUID> taskIds);

    @Query("SELECT tm FROM CtfTaskMaterial tm JOIN FETCH tm.material WHERE tm.taskId = :taskId AND tm.materialId = :materialId")
    Optional<CtfTaskMaterial> findByTaskIdAndMaterialIdWithMaterial(@Param("taskId") UUID taskId, @Param("materialId") UUID materialId);

    @Modifying
    @Query("DELETE FROM CtfTaskMaterial tm WHERE tm.taskId = :taskId")
    void deleteByTaskId(@Param("taskId") UUID taskId);
}
