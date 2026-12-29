package com.arcx.ctfplatform.academic.schedule.dto;

import com.arcx.ctfplatform.materials.entity.MaterialCategory;

import java.util.UUID;

public record ScheduleMaterialRefDto(
        UUID id,
        String title,
        MaterialCategory category,
        String originalFilename,
        String contentType,
        long fileSize
) {
}
