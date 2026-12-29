package com.arcx.ctfplatform.challenges.dto;

import java.util.UUID;

public record TaskMaterialContentResponse(
        UUID id,
        String title,
        String category,
        String originalFilename,
        long fileSize,
        String content
) {}
