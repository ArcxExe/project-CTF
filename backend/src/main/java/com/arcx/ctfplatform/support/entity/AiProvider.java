package com.arcx.ctfplatform.support.entity;

public enum AiProvider {
    OPENROUTER("deepseek/deepseek-chat", "https://openrouter.ai/api/v1"),
    GEMINI("gemini-2.5-flash-lite", "https://generativelanguage.googleapis.com/v1beta"),
    OPENAI_COMPATIBLE("gpt-4o-mini", null);

    private final String defaultModel;
    private final String officialBaseUrl;

    AiProvider(String defaultModel, String officialBaseUrl) {
        this.defaultModel = defaultModel;
        this.officialBaseUrl = officialBaseUrl;
    }

    public String defaultModel() {
        return defaultModel;
    }

    public String officialBaseUrl() {
        return officialBaseUrl;
    }
}
