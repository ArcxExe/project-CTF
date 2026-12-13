package com.arcx.ctfplatform.common.visibility;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.tests.entity.Test;

import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

public final class AudienceScope {

    public record StudentAudience(UUID flowId, UUID groupId) {
        public static final StudentAudience NONE = new StudentAudience(null, null);
    }

    public record ResolvedTargets(
            VisibilityScope scope,
            Set<AcademicFlow> flows,
            Set<AcademicGroup> groups
    ) {
    }

    private AudienceScope() {
    }

    public static StudentAudience resolveFromStudent(Student student, Map<UUID, AcademicGroup> groupMap) {
        if (student == null
                || student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION
                || student.getStatus() == StudentStatus.BLOCKED) {
            return StudentAudience.NONE;
        }
        AcademicGroup group = null;
        if (student.getGroupId() != null && groupMap != null && groupMap.containsKey(student.getGroupId())) {
            group = groupMap.get(student.getGroupId());
        } else {
            group = student.getAcademicGroup();
        }
        UUID groupId = group != null ? group.getId() : student.getGroupId();
        UUID flowId = group != null ? group.getStreamId() : null;
        return new StudentAudience(flowId, groupId);
    }

    public static Set<UUID> collectNarrowedFlowIds(Collection<AcademicGroup> groups) {
        if (groups == null || groups.isEmpty()) {
            return Collections.emptySet();
        }
        Set<UUID> narrowed = new HashSet<>();
        for (AcademicGroup group : groups) {
            if (group != null && group.getStreamId() != null) {
                narrowed.add(group.getStreamId());
            }
        }
        return narrowed;
    }

    public static Set<UUID> collectNarrowedFlowIds(
            Collection<UUID> groupIds,
            Map<UUID, AcademicGroup> groupMap
    ) {
        if (groupIds == null || groupIds.isEmpty() || groupMap == null || groupMap.isEmpty()) {
            return Collections.emptySet();
        }
        Set<UUID> narrowed = new HashSet<>();
        for (UUID groupId : groupIds) {
            if (groupId == null) {
                continue;
            }
            AcademicGroup group = groupMap.get(groupId);
            if (group != null && group.getStreamId() != null) {
                narrowed.add(group.getStreamId());
            }
        }
        return narrowed;
    }

    public static boolean isVisibleToStudent(
            VisibilityScope scope,
            Collection<AcademicFlow> flows,
            Collection<AcademicGroup> groups,
            StudentAudience studentAudience
    ) {
        if (scope == null || scope == VisibilityScope.ALL) {
            return true;
        }
        if (studentAudience == null) {
            return false;
        }
        if (studentAudience.groupId() != null && groups != null) {
            for (AcademicGroup group : groups) {
                if (group != null && studentAudience.groupId().equals(group.getId())) {
                    return true;
                }
            }
        }
        if (studentAudience.flowId() != null && flows != null) {
            Set<UUID> narrowedFlowIds = collectNarrowedFlowIds(groups);
            if (!narrowedFlowIds.contains(studentAudience.flowId())) {
                for (AcademicFlow flow : flows) {
                    if (flow != null && studentAudience.flowId().equals(flow.getId())) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    public static boolean isVisibleToStudentByIds(
            VisibilityScope scope,
            Set<UUID> flowIds,
            Set<UUID> groupIds,
            StudentAudience studentAudience
    ) {
        return isVisibleToStudentByIds(scope, flowIds, groupIds, studentAudience, null);
    }

    public static boolean isVisibleToStudentByIds(
            VisibilityScope scope,
            Set<UUID> flowIds,
            Set<UUID> groupIds,
            StudentAudience studentAudience,
            Map<UUID, AcademicGroup> groupMap
    ) {
        if (scope == null || scope == VisibilityScope.ALL) {
            return true;
        }
        if (studentAudience == null) {
            return false;
        }
        if (studentAudience.groupId() != null && groupIds != null && groupIds.contains(studentAudience.groupId())) {
            return true;
        }
        if (studentAudience.flowId() != null && flowIds != null && flowIds.contains(studentAudience.flowId())) {
            Set<UUID> narrowedFlowIds = collectNarrowedFlowIds(groupIds, groupMap);
            return !narrowedFlowIds.contains(studentAudience.flowId());
        }
        return false;
    }

    public static boolean isCompetitionVisibleToStudent(Competition comp, StudentAudience studentAudience) {
        if (comp == null) {
            return false;
        }
        return isVisibleToStudent(
                comp.getVisibilityScope(),
                safeFlows(comp),
                safeGroups(comp),
                studentAudience
        );
    }

    public static boolean isTestVisibleToStudent(Test test, StudentAudience studentAudience) {
        if (test == null) {
            return false;
        }
        return isVisibleToStudent(
                test.getVisibilityScope(),
                safeFlows(test),
                safeGroups(test),
                studentAudience
        );
    }

    public static ResolvedTargets resolveTargets(
            VisibilityScope requestedScope,
            List<UUID> flowIds,
            List<UUID> groupIds,
            AcademicFlowRepository flowRepository,
            AcademicGroupRepository groupRepository
    ) {
        Set<UUID> uniqueFlowIds = deduplicateIds(flowIds);
        Set<UUID> uniqueGroupIds = deduplicateIds(groupIds);

        VisibilityScope resolvedScope = requestedScope != null
                ? requestedScope
                : ((!uniqueFlowIds.isEmpty() || !uniqueGroupIds.isEmpty())
                        ? VisibilityScope.TARGETED
                        : VisibilityScope.ALL);

        if (resolvedScope == VisibilityScope.ALL) {
            return new ResolvedTargets(VisibilityScope.ALL, new LinkedHashSet<>(), new LinkedHashSet<>());
        }

        if (uniqueFlowIds.isEmpty() && uniqueGroupIds.isEmpty()) {
            throw new IllegalArgumentException(
                    "Для ограниченного доступа необходимо выбрать хотя бы один поток или группу"
            );
        }

        Set<AcademicFlow> flows = new LinkedHashSet<>();
        if (!uniqueFlowIds.isEmpty()) {
            if (flowRepository != null) {
                List<AcademicFlow> loaded = flowRepository.findAllById(uniqueFlowIds);
                if (loaded.size() != uniqueFlowIds.size()) {
                    throw new IllegalArgumentException("Academic flow not found");
                }
                flows.addAll(loaded);
            } else {
                for (UUID id : uniqueFlowIds) {
                    flows.add(AcademicFlow.builder().id(id).build());
                }
            }
        }

        Set<AcademicGroup> groups = new LinkedHashSet<>();
        if (!uniqueGroupIds.isEmpty()) {
            if (groupRepository != null) {
                List<AcademicGroup> loaded = groupRepository.findAllById(uniqueGroupIds);
                if (loaded.size() != uniqueGroupIds.size()) {
                    throw new IllegalArgumentException("Group not found");
                }
                groups.addAll(loaded);
            } else {
                for (UUID id : uniqueGroupIds) {
                    groups.add(AcademicGroup.builder().id(id).build());
                }
            }
        }

        if (!flows.isEmpty() && !groups.isEmpty()) {
            Set<UUID> narrowedFlowIds = collectNarrowedFlowIds(groups);
            if (!narrowedFlowIds.isEmpty()) {
                flows.removeIf(flow -> flow != null && flow.getId() != null && narrowedFlowIds.contains(flow.getId()));
            }
        }

        return new ResolvedTargets(VisibilityScope.TARGETED, flows, groups);
    }

    private static Set<UUID> deduplicateIds(List<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return Collections.emptySet();
        }
        Set<UUID> result = new LinkedHashSet<>();
        for (UUID id : ids) {
            if (id != null) {
                result.add(id);
            }
        }
        return result;
    }

    private static Collection<AcademicFlow> safeFlows(Competition comp) {
        try {
            Set<AcademicFlow> flows = comp.getTargetFlows();
            return flows != null ? flows : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static Collection<AcademicGroup> safeGroups(Competition comp) {
        try {
            Set<AcademicGroup> groups = comp.getTargetGroups();
            return groups != null ? groups : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static Collection<AcademicFlow> safeFlows(Test test) {
        try {
            Set<AcademicFlow> flows = test.getTargetFlows();
            return flows != null ? flows : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    private static Collection<AcademicGroup> safeGroups(Test test) {
        try {
            Set<AcademicGroup> groups = test.getTargetGroups();
            return groups != null ? groups : Collections.emptySet();
        } catch (RuntimeException ignored) {
            return Collections.emptySet();
        }
    }

    public static List<UUID> extractFlowIds(Collection<AcademicFlow> flows) {
        if (flows == null || flows.isEmpty()) {
            return Collections.emptyList();
        }
        return flows.stream().filter(Objects::nonNull).map(AcademicFlow::getId).filter(Objects::nonNull).toList();
    }

    public static List<String> extractFlowNames(Collection<AcademicFlow> flows) {
        if (flows == null || flows.isEmpty()) {
            return Collections.emptyList();
        }
        return flows.stream().filter(Objects::nonNull).map(AcademicFlow::getName).filter(Objects::nonNull).toList();
    }

    public static List<UUID> extractGroupIds(Collection<AcademicGroup> groups) {
        if (groups == null || groups.isEmpty()) {
            return Collections.emptyList();
        }
        return groups.stream().filter(Objects::nonNull).map(AcademicGroup::getId).filter(Objects::nonNull).toList();
    }

    public static List<String> extractGroupNames(Collection<AcademicGroup> groups) {
        if (groups == null || groups.isEmpty()) {
            return Collections.emptyList();
        }
        return groups.stream().filter(Objects::nonNull).map(AcademicGroup::getName).filter(Objects::nonNull).toList();
    }
}
