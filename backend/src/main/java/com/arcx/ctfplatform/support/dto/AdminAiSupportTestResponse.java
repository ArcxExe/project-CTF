package com.arcx.ctfplatform.support.dto;

public record AdminAiSupportTestResponse(
        boolean ok,
        long latencyMs,
        String replyPreview,
        String error
) {
}
