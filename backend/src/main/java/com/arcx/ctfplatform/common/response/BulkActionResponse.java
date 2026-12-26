package com.arcx.ctfplatform.common.response;

import java.util.List;

/**
 * Standard summary response returned by admin bulk operations.
 */
public record BulkActionResponse(
        int updatedCount,
        int skippedCount,
        List<String> errors
) {
    public static final int MAX_BATCH_SIZE = 200;

    public BulkActionResponse {
        errors = errors != null ? List.copyOf(errors) : List.of();
    }
}
