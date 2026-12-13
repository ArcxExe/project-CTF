package com.arcx.ctfplatform.common.visibility;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AudienceScopeTest {

    @Test
    @DisplayName("ALL scope is visible to students with or without a group")
    void testAllScopeVisibleToAnyStudent() {
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();

        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                new AudienceScope.StudentAudience(flowId, groupId)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.ALL,
                List.of(),
                List.of(),
                AudienceScope.StudentAudience.NONE
        ));
    }

    @Test
    @DisplayName("TARGETED with only targetGroups=[G2] is visible to G2 and hidden from G1 in same Flow 1")
    void testTargetedGroupOnlyHidesSiblingGroupInSameFlow() {
        UUID flow1Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow1).build();

        assertFalse(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g1Id)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g2Id)
        ));
    }

    @Test
    @DisplayName("TARGETED with Flow 1 + Group 2 (in Flow 1) is visible ONLY to Group 2 and hidden from Group 1")
    void testGroupNarrowsParentFlowInEntityCheck() {
        UUID flow1Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow1).build();

        assertFalse(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g1Id)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g2Id)
        ));
    }

    @Test
    @DisplayName("TARGETED with Flow 1 + Flow 2 + Group 2 (in Flow 1) is visible to G2 and G3 (in Flow 2), hidden from G1")
    void testGroupNarrowsOnlyOwnFlowWhileOtherFlowRemainsOpen() {
        UUID flow1Id = UUID.randomUUID();
        UUID flow2Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        UUID g3Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();
        AcademicFlow flow2 = AcademicFlow.builder().id(flow2Id).name("Flow 2").academicYear("2026").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow1).build();

        assertFalse(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1, flow2),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g1Id)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1, flow2),
                List.of(g2),
                new AudienceScope.StudentAudience(flow1Id, g2Id)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1, flow2),
                List.of(g2),
                new AudienceScope.StudentAudience(flow2Id, g3Id)
        ));
    }

    @Test
    @DisplayName("TARGETED with only Flow 1 and empty groups is visible to all groups in Flow 1 and hidden from Flow 2")
    void testWholeFlowVisibleWhenNoGroupsSelected() {
        UUID flow1Id = UUID.randomUUID();
        UUID flow2Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        UUID g3Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();

        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1),
                List.of(),
                new AudienceScope.StudentAudience(flow1Id, g1Id)
        ));
        assertTrue(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1),
                List.of(),
                new AudienceScope.StudentAudience(flow1Id, g2Id)
        ));
        assertFalse(AudienceScope.isVisibleToStudent(
                VisibilityScope.TARGETED,
                List.of(flow1),
                List.of(),
                new AudienceScope.StudentAudience(flow2Id, g3Id)
        ));
    }

    @Test
    @DisplayName("isVisibleToStudentByIds enforces flow-narrowing semantics using groupMap")
    void testIsVisibleToStudentByIdsNarrowsFlowsUsingGroupMap() {
        UUID flow1Id = UUID.randomUUID();
        UUID flow2Id = UUID.randomUUID();
        UUID g1Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        UUID g3Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();
        AcademicFlow flow2 = AcademicFlow.builder().id(flow2Id).name("Flow 2").academicYear("2026").build();
        AcademicGroup g1 = AcademicGroup.builder().id(g1Id).name("G1").academicFlow(flow1).build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow1).build();
        AcademicGroup g3 = AcademicGroup.builder().id(g3Id).name("G3").academicFlow(flow2).build();
        Map<UUID, AcademicGroup> groupMap = Map.of(g1Id, g1, g2Id, g2, g3Id, g3);

        assertFalse(AudienceScope.isVisibleToStudentByIds(
                VisibilityScope.TARGETED,
                Set.of(flow1Id, flow2Id),
                Set.of(g2Id),
                new AudienceScope.StudentAudience(flow1Id, g1Id),
                groupMap
        ));
        assertTrue(AudienceScope.isVisibleToStudentByIds(
                VisibilityScope.TARGETED,
                Set.of(flow1Id, flow2Id),
                Set.of(g2Id),
                new AudienceScope.StudentAudience(flow1Id, g2Id),
                groupMap
        ));
        assertTrue(AudienceScope.isVisibleToStudentByIds(
                VisibilityScope.TARGETED,
                Set.of(flow1Id, flow2Id),
                Set.of(g2Id),
                new AudienceScope.StudentAudience(flow2Id, g3Id),
                groupMap
        ));
    }

    @Test
    @DisplayName("resolveTargets strips Flow 1 when Group 2 (in Flow 1) is selected while keeping Flow 2")
    void testResolveTargetsStripsNarrowedParentFlow() {
        UUID flow1Id = UUID.randomUUID();
        UUID flow2Id = UUID.randomUUID();
        UUID g2Id = UUID.randomUUID();
        AcademicFlow flow1 = AcademicFlow.builder().id(flow1Id).name("Flow 1").academicYear("2026").build();
        AcademicFlow flow2 = AcademicFlow.builder().id(flow2Id).name("Flow 2").academicYear("2026").build();
        AcademicGroup g2 = AcademicGroup.builder().id(g2Id).name("G2").academicFlow(flow1).build();

        AcademicFlowRepository flowRepo = mock(AcademicFlowRepository.class);
        AcademicGroupRepository groupRepo = mock(AcademicGroupRepository.class);
        when(flowRepo.findAllById(Set.of(flow1Id, flow2Id))).thenReturn(List.of(flow1, flow2));
        when(groupRepo.findAllById(Set.of(g2Id))).thenReturn(List.of(g2));

        AudienceScope.ResolvedTargets targets = AudienceScope.resolveTargets(
                VisibilityScope.TARGETED,
                List.of(flow1Id, flow2Id),
                List.of(g2Id),
                flowRepo,
                groupRepo
        );

        assertEquals(VisibilityScope.TARGETED, targets.scope());
        assertEquals(Set.of(flow2), targets.flows());
        assertEquals(Set.of(g2), targets.groups());
    }
}
