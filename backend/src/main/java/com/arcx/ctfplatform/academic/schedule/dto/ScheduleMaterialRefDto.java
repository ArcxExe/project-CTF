package com.arcx.ctfplatform.academic.schedule.dto;

import java.util.UUID;

public record ScheduleMaterialRefDto(
        UUID id,
        String title,
        String category,
        String originalFilename,
        String contentType,
        long fileSize
) {
}
