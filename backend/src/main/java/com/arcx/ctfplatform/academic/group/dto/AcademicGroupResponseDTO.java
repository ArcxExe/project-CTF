package com.arcx.ctfplatform.academic.group.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.common.config.IMapping;

public record AcademicGroupResponseDTO(
        String name,
        UUID id,
        Instant createdAt,
        UUID streamId,
        Integer maxLabs,
        Integer ctfNorm,
        int labsCount,
        int ktCount,
        double maxLabScore,
        List<GroupCurriculum.GroupLabConfig> labConfigs,
        List<GroupCurriculum.GroupKtConfig> ktConfigs) {

    public AcademicGroupResponseDTO(String name, UUID id, Instant createdAt, UUID streamId, Integer maxLabs) {
        this(
                name, id, createdAt, streamId, maxLabs, AcademicGroup.DEFAULT_CTF_NORM,
                GroupCurriculum.DEFAULT_LABS_COUNT, GroupCurriculum.DEFAULT_KT_COUNT,
                GroupCurriculum.DEFAULT.maxLabScore(),
                GroupCurriculum.DEFAULT_LAB_CONFIGS, GroupCurriculum.DEFAULT_KT_CONFIGS
        );
    }

    public AcademicGroupResponseDTO(String name, UUID id, Instant createdAt, UUID streamId, Integer maxLabs, Integer ctfNorm) {
        this(
                name, id, createdAt, streamId, maxLabs, ctfNorm,
                GroupCurriculum.DEFAULT_LABS_COUNT, GroupCurriculum.DEFAULT_KT_COUNT,
                GroupCurriculum.DEFAULT.maxLabScore(),
                GroupCurriculum.DEFAULT_LAB_CONFIGS, GroupCurriculum.DEFAULT_KT_CONFIGS
        );
    }

    @Component
    public static class Mapper implements IMapping<AcademicGroup, AcademicGroupResponseDTO> {

        @Override
        public AcademicGroupResponseDTO mapping(AcademicGroup from) {
            if (from == null) {
                return null;
            }
            GroupCurriculum curriculum = GroupCurriculum.resolve(from);
            return new AcademicGroupResponseDTO(
                    from.getName(),
                    from.getId(),
                    from.getCreatedAt(),
                    from.getStreamId(),
                    from.getMaxLabs(),
                    AcademicGroup.resolveCtfNorm(from),
                    curriculum.labsCount(),
                    curriculum.ktCount(),
                    curriculum.maxLabScore(),
                    curriculum.labConfigs(),
                    curriculum.ktConfigs());
        }
    }
}
