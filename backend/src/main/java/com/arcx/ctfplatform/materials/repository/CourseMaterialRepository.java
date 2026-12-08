package com.arcx.ctfplatform.materials.repository;

import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CourseMaterialRepository extends JpaRepository<CourseMaterial, UUID> {

    @Query("SELECT m FROM CourseMaterial m LEFT JOIN FETCH m.academicFlow LEFT JOIN FETCH m.academicGroup ORDER BY m.createdAt DESC")
    List<CourseMaterial> findAllWithScopeOrderByCreatedAtDesc();

    @Query("""
            SELECT m FROM CourseMaterial m
            LEFT JOIN FETCH m.academicFlow
            LEFT JOIN FETCH m.academicGroup
            WHERE m.published = true
              AND (
                m.visibilityScope = com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope.ALL
                OR (:flowId IS NOT NULL AND m.visibilityScope = com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope.STREAM AND m.academicFlow.id = :flowId)
                OR (:groupId IS NOT NULL AND m.visibilityScope = com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope.GROUP AND m.academicGroup.id = :groupId)
              )
            ORDER BY m.createdAt DESC
            """)
    List<CourseMaterial> findVisibleForStudent(@Param("flowId") UUID flowId, @Param("groupId") UUID groupId);

    @Query("SELECT m FROM CourseMaterial m LEFT JOIN FETCH m.academicFlow LEFT JOIN FETCH m.academicGroup WHERE m.id = :id")
    Optional<CourseMaterial> findByIdWithScope(@Param("id") UUID id);

    @Query("SELECT m.storedPath FROM CourseMaterial m WHERE m.academicFlow.id = :flowId")
    List<String> findStoredPathsByFlowId(@Param("flowId") UUID flowId);

    @Query("SELECT m.storedPath FROM CourseMaterial m WHERE m.academicGroup.id = :groupId")
    List<String> findStoredPathsByGroupId(@Param("groupId") UUID groupId);

    @Query("SELECT m.storedPath FROM CourseMaterial m WHERE m.academicGroup.academicFlow.id = :flowId")
    List<String> findStoredPathsByGroupFlowId(@Param("flowId") UUID flowId);

    @Query("SELECT m.storedPath FROM CourseMaterial m WHERE m.visibilityScope <> com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope.ALL")
    List<String> findAllScopedStoredPaths();
}
