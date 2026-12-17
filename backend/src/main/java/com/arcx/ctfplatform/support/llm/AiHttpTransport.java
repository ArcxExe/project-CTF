package com.arcx.ctfplatform.support.llm;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

/**
 * Minimal HTTP JSON POST abstraction so LLM adapters can be unit-tested without network calls.
 */
public interface AiHttpTransport {

    HttpResult postJson(String url, Map<String, String> headers, String jsonBody, Duration requestTimeout);

    record HttpResult(int statusCode, String body) {
    }

    @Component
    class DefaultAiHttpTransport implements AiHttpTransport {

        private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
        private static final Duration DEFAULT_REQUEST_TIMEOUT = Duration.ofSeconds(45);

        private final HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();

        @Override
        public HttpResult postJson(String url, Map<String, String> headers, String jsonBody, Duration requestTimeout) {
            Duration timeout = requestTimeout != null ? requestTimeout : DEFAULT_REQUEST_TIMEOUT;
            URI uri;
            try {
                uri = URI.create(url);
            } catch (IllegalArgumentException ex) {
                throw new AiLlmException("Invalid LLM provider request URL", 400);
            }

            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(timeout)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8));
            if (headers != null) {
                try {
                    headers.forEach(builder::setHeader);
                } catch (IllegalArgumentException ex) {
                    throw new AiLlmException("Invalid LLM provider request header", 400);
                }
            }

            HttpRequest request;
            try {
                request = builder.build();
            } catch (IllegalArgumentException ex) {
                throw new AiLlmException("Invalid LLM provider request configuration", 400);
            }

            try {
                HttpResponse<String> response = httpClient.send(
                        request,
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
                );
                return new HttpResult(response.statusCode(), response.body());
            } catch (HttpTimeoutException ex) {
                throw new AiLlmException("LLM provider request timed out", 504, ex);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new AiLlmException("LLM provider request was interrupted", 504, ex);
            } catch (IOException ex) {
                throw new AiLlmException("LLM provider network error: " + ex.getMessage(), 502, ex);
            }
        }
    }
}
