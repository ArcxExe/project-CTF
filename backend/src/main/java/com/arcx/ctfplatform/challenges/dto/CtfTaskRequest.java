package com.arcx.ctfplatform.challenges.dto;

import com.arcx.ctfplatform.challenges.entity.TaskType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.Collections;
import java.util.List;
import java.util.UUID;

public record CtfTaskRequest(
        @NotBlank @Size(max = 200) String title,
        String description,
        String category,
        String difficulty,
        @NotNull @Min(1) Integer baseScore,
        String flag,
        Boolean isFirstBloodOnly,
        Integer maxScore,
        TaskType taskType,
        List<String> attachments,
        @Size(max = 64) String taskCode,
        @Size(max = 50) String bankId,
        @Size(max = 30) String pool,
        Integer wave,
        String solutionInternal,
        List<UUID> materialIds
) {
    public CtfTaskRequest(String title, String description, String category, String difficulty, Integer baseScore, String flag) {
        this(title, description, category, difficulty, baseScore, flag, false, baseScore, TaskType.FLAG, Collections.emptyList(), null, null, null, null, null, null);
    }

    public CtfTaskRequest(String title, String description, String category, String difficulty, Integer baseScore, String flag, Boolean isFirstBloodOnly, Integer maxScore) {
        this(title, description, category, difficulty, baseScore, flag, isFirstBloodOnly, maxScore, TaskType.FLAG, Collections.emptyList(), null, null, null, null, null, null);
    }

    public CtfTaskRequest(String title, String description, String category, String difficulty, Integer baseScore, String flag, Boolean isFirstBloodOnly, Integer maxScore, TaskType taskType, List<String> attachments) {
        this(title, description, category, difficulty, baseScore, flag, isFirstBloodOnly, maxScore, taskType, attachments, null, null, null, null, null, null);
    }

    public CtfTaskRequest(String title, String description, String category, String difficulty, Integer baseScore, String flag, Boolean isFirstBloodOnly, Integer maxScore, TaskType taskType, List<String> attachments, String taskCode, String bankId, String pool, Integer wave, String solutionInternal) {
        this(title, description, category, difficulty, baseScore, flag, isFirstBloodOnly, maxScore, taskType, attachments, taskCode, bankId, pool, wave, solutionInternal, null);
    }
}
