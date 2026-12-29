package com.arcx.ctfplatform.academic.group.dto;

import java.util.List;
import java.util.UUID;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AcademicGroupRequestDTO(
    @NotBlank(message = "Название группы обязательно")
    @Size(max = 50, message = "Название группы не должно превышать 50 символов")
    String name,
    UUID streamId,
    @Min(value = 0, message = "Количество лабораторных работ не может быть отрицательным")
    @Max(value = GroupCurriculum.MAX_LABS_COUNT, message = "Количество лабораторных работ не должно превышать 20")
    Integer maxLabs,
    @Min(value = AcademicGroup.MIN_CTF_NORM, message = "Норматив CTF должен быть не меньше 1")
    @Max(value = AcademicGroup.MAX_CTF_NORM, message = "Норматив CTF не должен превышать 100000")
    Integer ctfNorm,
    @Min(value = GroupCurriculum.MIN_KT_COUNT, message = "Количество КТ должно быть не меньше 1")
    @Max(value = GroupCurriculum.MAX_KT_COUNT, message = "Количество КТ не должно превышать 12")
    Integer ktCount,
    List<GroupCurriculum.GroupLabConfig> labConfigs,
    List<GroupCurriculum.GroupKtConfig> ktConfigs,
    @Min(value = AcademicGroup.MIN_ATTENDANCE_SESSIONS, message = "Количество лекций должно быть не меньше 1")
    @Max(value = AcademicGroup.MAX_ATTENDANCE_SESSIONS, message = "Количество лекций не должно превышать 30")
    Integer lecturesCount,
    @Min(value = AcademicGroup.MIN_ATTENDANCE_SESSIONS, message = "Количество практик должно быть не меньше 1")
    @Max(value = AcademicGroup.MAX_ATTENDANCE_SESSIONS, message = "Количество практик не должно превышать 30")
    Integer practicesCount
) {
    public AcademicGroupRequestDTO(String name, UUID streamId, Integer maxLabs) {
        this(name, streamId, maxLabs, null, null, null, null, null, null);
    }

    public AcademicGroupRequestDTO(String name, UUID streamId, Integer maxLabs, Integer ctfNorm) {
        this(name, streamId, maxLabs, ctfNorm, null, null, null, null, null);
    }

    public AcademicGroupRequestDTO(
            String name,
            UUID streamId,
            Integer maxLabs,
            Integer ctfNorm,
            Integer ktCount,
            List<GroupCurriculum.GroupLabConfig> labConfigs,
            List<GroupCurriculum.GroupKtConfig> ktConfigs
    ) {
        this(name, streamId, maxLabs, ctfNorm, ktCount, labConfigs, ktConfigs, null, null);
    }
}
