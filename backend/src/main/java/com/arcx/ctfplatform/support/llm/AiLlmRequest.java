package com.arcx.ctfplatform.support.llm;

import com.arcx.ctfplatform.support.entity.AiProvider;

import java.util.List;

/**
 * Provider-agnostic completion request executed by {@link AiLlmClient}.
 */
public record AiLlmRequest(
        AiProvider provider,
        String apiBaseUrl,
        String apiKey,
        String model,
        List<AiLlmMessage> messages,
        Integer maxTokens
) {
    public AiLlmRequest(
            AiProvider provider,
            String apiBaseUrl,
            String apiKey,
            String model,
            List<AiLlmMessage> messages
    ) {
        this(provider, apiBaseUrl, apiKey, model, messages, null);
    }
}
