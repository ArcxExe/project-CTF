package com.arcx.ctfplatform.materials.dto;

import java.nio.file.Path;

public record MaterialFileDownload(
        Path filePath,
        String originalFilename,
        String contentType,
        long fileSize,
        boolean viewable
) {}
