package com.arcx.ctfplatform.support.llm;

/**
 * Safe, key-redacted exception raised when an LLM provider call fails.
 */
public class AiLlmException extends RuntimeException {

    private final int httpStatus;

    public AiLlmException(String message, int httpStatus) {
        super(message);
        this.httpStatus = httpStatus;
    }

    public AiLlmException(String message, int httpStatus, Throwable cause) {
        super(message, cause);
        this.httpStatus = httpStatus;
    }

    public int getHttpStatus() {
        return httpStatus;
    }
}
