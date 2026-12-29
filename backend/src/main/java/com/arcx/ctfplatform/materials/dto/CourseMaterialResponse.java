package com.arcx.ctfplatform.materials.dto;

import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;

import java.time.Instant;
import java.util.UUID;

public record CourseMaterialResponse(
        UUID id,
        String title,
        String description,
        String category,
        MaterialVisibilityScope visibilityScope,
        UUID streamId,
        String streamName,
        UUID groupId,
        String groupName,
        boolean published,
        String originalFilename,
        String contentType,
        long fileSize,
        boolean viewable,
        String previewType,
        Instant createdAt,
        Instant updatedAt
) {}
