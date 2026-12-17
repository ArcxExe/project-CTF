package com.arcx.ctfplatform.support.llm;

/**
 * Single conversation message sent to an LLM provider.
 */
public record AiLlmMessage(String role, String content) {
}
