package com.arcx.ctfplatform.challenges.dto;

import java.util.UUID;

public record TaskAttachedMaterialDto(
        UUID id,
        String title,
        String category,
        String originalFilename,
        long fileSize
) {}
