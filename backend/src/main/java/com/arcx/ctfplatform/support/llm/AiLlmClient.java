package com.arcx.ctfplatform.support.llm;

import com.arcx.ctfplatform.support.entity.AiProvider;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Provider-specific HTTP adapter for OpenRouter, Google Gemini, and OpenAI-compatible endpoints.
 */
@Service
public class AiLlmClient {

    public static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(45);
    public static final int DEFAULT_MAX_TOKENS = 1536;
    public static final int TEST_MAX_TOKENS = 128;
    private static final int MAX_ERROR_DETAIL_LENGTH = 300;
    private static final String REDACTED = "[REDACTED]";

    private final AiHttpTransport transport;
    private final ObjectMapper objectMapper;

    public AiLlmClient(AiHttpTransport transport, ObjectMapper objectMapper) {
        this.transport = transport;
        this.objectMapper = objectMapper;
    }

    /**
     * Executes a chat completion call against the configured provider and returns the assistant text.
     */
    public String complete(AiLlmRequest request) {
        if (request == null || request.provider() == null) {
            throw new IllegalArgumentException("LLM provider must be specified");
        }
        if (request.apiKey() == null || request.apiKey().isBlank()) {
            throw new IllegalArgumentException("LLM API key must not be blank");
        }
        if (request.messages() == null || request.messages().isEmpty()) {
            throw new IllegalArgumentException("At least one message is required");
        }

        String apiKey = request.apiKey().trim();
        if (containsControlChars(apiKey)) {
            throw new IllegalArgumentException("LLM API key contains invalid control characters");
        }
        String model = resolveModel(request.provider(), request.model());
        ProviderRequest providerRequest = buildProviderRequest(request, apiKey, model);

        AiHttpTransport.HttpResult result;
        try {
            result = transport.postJson(
                    providerRequest.url(),
                    providerRequest.headers(),
                    providerRequest.jsonBody(),
                    REQUEST_TIMEOUT
            );
        } catch (AiLlmException ex) {
            String sanitized = sanitizeError(ex.getMessage(), apiKey);
            throw new AiLlmException(
                    sanitized.isEmpty() ? "LLM provider request failed" : sanitized,
                    ex.getHttpStatus()
            );
        }

        if (result == null) {
            throw new AiLlmException("LLM provider returned no HTTP response", 502);
        }
        if (result.statusCode() < 200 || result.statusCode() >= 300) {
            String rawError = extractProviderErrorDetail(result.body());
            String detail = sanitizeError(rawError, apiKey);
            String message = detail.isEmpty()
                    ? "Provider returned HTTP " + result.statusCode()
                    : "Provider returned HTTP " + result.statusCode() + ": " + detail;
            throw new AiLlmException(message, result.statusCode());
        }

        String reply = extractReply(request.provider(), result.body());
        if (reply == null || reply.isBlank()) {
            throw new AiLlmException("LLM provider returned an empty response", 502);
        }
        return reply.trim();
    }

    /**
     * Validates and normalizes an administrator-configured OpenAI-compatible base URL.
     */
    public static String validateCustomBaseUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IllegalArgumentException("API base URL must not be blank");
        }
        String normalized = rawUrl.trim().replaceAll("/+$", "");
        URI uri;
        try {
            uri = URI.create(normalized);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Invalid API base URL", ex);
        }
        String scheme = uri.getScheme();
        if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))) {
            throw new IllegalArgumentException("API base URL must use http or https");
        }
        if (uri.getHost() == null || uri.getHost().isBlank()) {
            throw new IllegalArgumentException("API base URL must include a valid host");
        }
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("API base URL must not contain query parameters or fragments");
        }
        return normalized;
    }

    static String sanitizeError(String rawDetail, String apiKey) {
        if (rawDetail == null) {
            return "";
        }
        String sanitized = rawDetail;
        if (apiKey != null && !apiKey.isBlank()) {
            String trimmedKey = apiKey.trim();
            sanitized = sanitized.replace(apiKey, REDACTED);
            sanitized = sanitized.replace(trimmedKey, REDACTED);
            String encodedKey = URLEncoder.encode(trimmedKey, StandardCharsets.UTF_8);
            if (!encodedKey.equals(trimmedKey)) {
                sanitized = sanitized.replace(encodedKey, REDACTED);
            }
        }
        sanitized = sanitized.replaceAll("\\s+", " ").trim();
        if (sanitized.length() > MAX_ERROR_DETAIL_LENGTH) {
            return sanitized.substring(0, MAX_ERROR_DETAIL_LENGTH - 3) + "...";
        }
        return sanitized;
    }

    private ProviderRequest buildProviderRequest(AiLlmRequest request, String apiKey, String model) {
        int maxTokens = resolveMaxTokens(request.maxTokens());
        return switch (request.provider()) {
            case OPENROUTER -> buildOpenAiCompatibleRequest(
                    request.provider().officialBaseUrl(),
                    apiKey,
                    model,
                    request.messages(),
                    maxTokens
            );
            case OPENAI_COMPATIBLE -> buildOpenAiCompatibleRequest(
                    validateCustomBaseUrl(request.apiBaseUrl()),
                    apiKey,
                    model,
                    request.messages(),
                    maxTokens
            );
            case GEMINI -> buildGeminiRequest(
                    request.provider().officialBaseUrl(),
                    apiKey,
                    model,
                    request.messages(),
                    maxTokens
            );
        };
    }

    private ProviderRequest buildOpenAiCompatibleRequest(
            String baseUrl,
            String apiKey,
            String model,
            List<AiLlmMessage> messages,
            int maxTokens
    ) {
        List<Map<String, String>> serializedMessages = new ArrayList<>();
        for (AiLlmMessage message : messages) {
            if (message == null || message.content() == null || message.content().isBlank()) {
                continue;
            }
            String role = normalizeOpenAiRole(message.role());
            serializedMessages.add(Map.of("role", role, "content", message.content()));
        }
        if (serializedMessages.isEmpty()) {
            throw new IllegalArgumentException("At least one non-blank message is required");
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("messages", serializedMessages);
        payload.put("max_tokens", maxTokens);

        Map<String, String> headers = Map.of(
                "Authorization", "Bearer " + apiKey,
                "Content-Type", "application/json"
        );
        return new ProviderRequest(baseUrl + "/chat/completions", headers, writeJson(payload));
    }

    private ProviderRequest buildGeminiRequest(
            String baseUrl,
            String apiKey,
            String model,
            List<AiLlmMessage> messages,
            int maxTokens
    ) {
        List<Map<String, String>> systemParts = new ArrayList<>();
        List<GeminiTurn> turns = new ArrayList<>();

        for (AiLlmMessage message : messages) {
            if (message == null || message.content() == null || message.content().isBlank()) {
                continue;
            }
            if ("system".equalsIgnoreCase(message.role())) {
                systemParts.add(Map.of("text", message.content()));
                continue;
            }
            String geminiRole = isAssistantRole(message.role()) ? "model" : "user";
            if (!turns.isEmpty() && turns.get(turns.size() - 1).role().equals(geminiRole)) {
                turns.get(turns.size() - 1).parts().add(Map.of("text", message.content()));
            } else {
                List<Map<String, String>> parts = new ArrayList<>();
                parts.add(Map.of("text", message.content()));
                turns.add(new GeminiTurn(geminiRole, parts));
            }
        }

        if (turns.isEmpty()) {
            throw new IllegalArgumentException("At least one non-system message is required for Gemini");
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        if (!systemParts.isEmpty()) {
            payload.put("system_instruction", Map.of("parts", systemParts));
        }
        List<Map<String, Object>> contents = new ArrayList<>(turns.size());
        for (GeminiTurn turn : turns) {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("role", turn.role());
            entry.put("parts", turn.parts());
            contents.add(entry);
        }
        payload.put("contents", contents);
        payload.put("generationConfig", Map.of("maxOutputTokens", maxTokens));

        String normalizedModel = model.startsWith("models/") ? model.substring("models/".length()) : model;
        String url = baseUrl + "/models/" + URLEncoder.encode(normalizedModel, StandardCharsets.UTF_8) + ":generateContent";
        Map<String, String> headers = Map.of(
                "x-goog-api-key", apiKey,
                "Content-Type", "application/json"
        );
        return new ProviderRequest(url, headers, writeJson(payload));
    }

    private String extractProviderErrorDetail(String body) {
        if (body == null || body.isBlank()) {
            return body;
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode nestedMessage = root.path("error").path("message");
            if (nestedMessage.isTextual() && !nestedMessage.asText().isBlank()) {
                return nestedMessage.asText();
            }
            JsonNode topMessage = root.path("message");
            if (topMessage.isTextual() && !topMessage.asText().isBlank()) {
                return topMessage.asText();
            }
        } catch (JsonProcessingException ignored) {
            // Fall back to raw response body when provider error is not JSON.
        }
        return body;
    }

    private static int resolveMaxTokens(Integer requested) {
        return (requested != null && requested > 0) ? requested : DEFAULT_MAX_TOKENS;
    }

    private String extractReply(AiProvider provider, String body) {
        if (body == null || body.isBlank()) {
            return null;
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(body);
        } catch (JsonProcessingException ex) {
            throw new AiLlmException("Invalid JSON response from LLM provider", 502, ex);
        }

        if (provider == AiProvider.GEMINI) {
            return extractGeminiReply(root);
        }
        return extractOpenAiReply(root);
    }

    private static String extractOpenAiReply(JsonNode root) {
        JsonNode choices = root.path("choices");
        if (!choices.isArray() || choices.isEmpty()) {
            return null;
        }
        JsonNode contentNode = choices.get(0).path("message").path("content");
        if (contentNode.isTextual()) {
            return contentNode.asText();
        }
        if (contentNode.isArray()) {
            StringBuilder sb = new StringBuilder();
            for (JsonNode part : contentNode) {
                if (part.isTextual()) {
                    sb.append(part.asText());
                } else if (part.has("text") && part.path("text").isTextual()) {
                    sb.append(part.path("text").asText());
                }
            }
            return sb.toString();
        }
        return null;
    }

    private static String extractGeminiReply(JsonNode root) {
        JsonNode candidates = root.path("candidates");
        if (!candidates.isArray() || candidates.isEmpty()) {
            return null;
        }
        JsonNode parts = candidates.get(0).path("content").path("parts");
        if (!parts.isArray() || parts.isEmpty()) {
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for (JsonNode part : parts) {
            if (part.path("thought").asBoolean(false)) {
                continue;
            }
            if (part.has("text") && part.path("text").isTextual()) {
                sb.append(part.path("text").asText());
            }
        }
        return sb.toString();
    }

    private String writeJson(Map<String, Object> payload) {
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize LLM request payload", ex);
        }
    }

    private static boolean containsControlChars(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || Character.isISOControl(ch)) {
                return true;
            }
        }
        return false;
    }

    private static String resolveModel(AiProvider provider, String rawModel) {
        if (rawModel == null || rawModel.isBlank()) {
            return provider.defaultModel();
        }
        return rawModel.trim();
    }

    private static String normalizeOpenAiRole(String rawRole) {
        if (rawRole == null || rawRole.isBlank()) {
            return "user";
        }
        String lower = rawRole.trim().toLowerCase();
        return switch (lower) {
            case "system", "user", "assistant" -> lower;
            case "model" -> "assistant";
            default -> "user";
        };
    }

    private static boolean isAssistantRole(String rawRole) {
        return "assistant".equalsIgnoreCase(rawRole) || "model".equalsIgnoreCase(rawRole);
    }

    private record ProviderRequest(String url, Map<String, String> headers, String jsonBody) {
    }

    private record GeminiTurn(String role, List<Map<String, String>> parts) {
    }
}
