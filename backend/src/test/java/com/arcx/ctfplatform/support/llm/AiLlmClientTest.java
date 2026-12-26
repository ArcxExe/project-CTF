package com.arcx.ctfplatform.support.llm;

import com.arcx.ctfplatform.support.entity.AiProvider;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AiLlmClientTest {

    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    @Test
    void sendsOpenRouterRequestAndParsesArrayContent() throws Exception {
        AtomicReference<String> capturedUrl = new AtomicReference<>();
        AtomicReference<Map<String, String>> capturedHeaders = new AtomicReference<>();
        AtomicReference<String> capturedBody = new AtomicReference<>();
        AtomicReference<Duration> capturedTimeout = new AtomicReference<>();

        AiHttpTransport transport = (url, headers, jsonBody, requestTimeout) -> {
            capturedUrl.set(url);
            capturedHeaders.set(headers);
            capturedBody.set(jsonBody);
            capturedTimeout.set(requestTimeout);
            return new AiHttpTransport.HttpResult(
                    200,
                    """
                    {
                      "choices": [
                        {
                          "message": {
                            "role": "assistant",
                            "content": [
                              {"type": "text", "text": "Привет, "},
                              {"type": "text", "text": "студент!"}
                            ]
                          }
                        }
                      ]
                    }
                    """
            );
        };

        AiLlmClient client = new AiLlmClient(transport, objectMapper);
        String reply = client.complete(new AiLlmRequest(
                AiProvider.OPENROUTER,
                null,
                "sk-or-test-key",
                null,
                List.of(
                        new AiLlmMessage("system", "You are a helpful assistant."),
                        new AiLlmMessage("user", "Помоги с заданием")
                )
        ));

        assertEquals("Привет, студент!", reply);
        assertEquals("https://openrouter.ai/api/v1/chat/completions", capturedUrl.get());
        assertEquals("Bearer sk-or-test-key", capturedHeaders.get().get("Authorization"));
        assertEquals("application/json", capturedHeaders.get().get("Content-Type"));
        assertEquals(Duration.ofSeconds(45), capturedTimeout.get());

        JsonNode requestJson = objectMapper.readTree(capturedBody.get());
        assertEquals("deepseek/deepseek-chat", requestJson.path("model").asString());
        assertEquals(2, requestJson.path("messages").size());
        assertEquals("system", requestJson.path("messages").get(0).path("role").asString());
        assertEquals("user", requestJson.path("messages").get(1).path("role").asString());
    }

    @Test
    void sendsGeminiRequestMergingConsecutiveRolesAndSystemInstruction() throws Exception {
        AtomicReference<String> capturedUrl = new AtomicReference<>();
        AtomicReference<Map<String, String>> capturedHeaders = new AtomicReference<>();
        AtomicReference<String> capturedBody = new AtomicReference<>();

        AiHttpTransport transport = (url, headers, jsonBody, requestTimeout) -> {
            capturedUrl.set(url);
            capturedHeaders.set(headers);
            capturedBody.set(jsonBody);
            return new AiHttpTransport.HttpResult(
                    200,
                    """
                    {
                      "candidates": [
                        {
                          "content": {
                            "role": "model",
                            "parts": [
                              {"text": "Ответ "},
                              {"text": "от Gemini"}
                            ]
                          }
                        }
                      ]
                    }
                    """
            );
        };

        AiLlmClient client = new AiLlmClient(transport, objectMapper);
        String reply = client.complete(new AiLlmRequest(
                AiProvider.GEMINI,
                null,
                "AIzaTestKey123",
                "gemini-2.5-flash-lite",
                List.of(
                        new AiLlmMessage("system", "Context block"),
                        new AiLlmMessage("user", "First user turn"),
                        new AiLlmMessage("user", "Second user turn"),
                        new AiLlmMessage("assistant", "Previous answer"),
                        new AiLlmMessage("user", "Follow-up")
                )
        ));

        assertEquals("Ответ от Gemini", reply);
        assertEquals(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent",
                capturedUrl.get()
        );
        assertEquals("AIzaTestKey123", capturedHeaders.get().get("x-goog-api-key"));
        assertNull(capturedHeaders.get().get("Authorization"));

        JsonNode requestJson = objectMapper.readTree(capturedBody.get());
        JsonNode systemParts = requestJson.path("system_instruction").path("parts");
        assertTrue(systemParts.isArray());
        assertEquals(1, systemParts.size());
        assertEquals("Context block", systemParts.get(0).path("text").asString());

        JsonNode contents = requestJson.path("contents");
        assertEquals(3, contents.size());
        assertEquals("user", contents.get(0).path("role").asString());
        assertEquals(2, contents.get(0).path("parts").size());
        assertEquals("First user turn", contents.get(0).path("parts").get(0).path("text").asString());
        assertEquals("Second user turn", contents.get(0).path("parts").get(1).path("text").asString());
        assertEquals("model", contents.get(1).path("role").asString());
        assertEquals("user", contents.get(2).path("role").asString());
    }

    @Test
    void validatesOpenAiCompatibleBaseUrlAndRejectsInvalidSchemes() throws Exception {
        assertEquals("http://localhost:11434/v1", AiLlmClient.validateCustomBaseUrl("http://localhost:11434/v1///"));
        assertThrows(IllegalArgumentException.class, () -> AiLlmClient.validateCustomBaseUrl("ftp://example.com"));
        assertThrows(IllegalArgumentException.class, () -> AiLlmClient.validateCustomBaseUrl("   "));
        assertThrows(IllegalArgumentException.class, () -> AiLlmClient.validateCustomBaseUrl("https://"));

        AtomicReference<String> capturedUrl = new AtomicReference<>();
        AtomicReference<String> capturedBody = new AtomicReference<>();
        AiHttpTransport transport = (url, headers, jsonBody, requestTimeout) -> {
            capturedUrl.set(url);
            capturedBody.set(jsonBody);
            return new AiHttpTransport.HttpResult(
                    200,
                    """
                    {
                      "choices": [
                        {
                          "message": {
                            "role": "assistant",
                            "content": "Local model reply"
                          }
                        }
                      ]
                    }
                    """
            );
        };

        AiLlmClient client = new AiLlmClient(transport, objectMapper);
        String reply = client.complete(new AiLlmRequest(
                AiProvider.OPENAI_COMPATIBLE,
                "http://localhost:11434/v1///",
                "local-token",
                null,
                List.of(new AiLlmMessage("user", "ping"))
        ));

        assertEquals("Local model reply", reply);
        assertEquals("http://localhost:11434/v1/chat/completions", capturedUrl.get());
        assertEquals("gpt-4o-mini", objectMapper.readTree(capturedBody.get()).path("model").asString());
    }

    @Test
    void sanitizesApiKeyFromProviderErrorBody() {
        String secret = "sk-or-secret-token-999";
        AiHttpTransport transport = (url, headers, body, timeout) ->
                new AiHttpTransport.HttpResult(401, "Invalid key: Bearer " + secret + " rejected");
        AiLlmClient client = new AiLlmClient(transport, JsonMapper.builder().build());
        AiLlmException ex = assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.OPENROUTER,
                        null,
                        secret,
                        "deepseek/deepseek-chat",
                        List.of(new AiLlmMessage("user", "hi"))
                )));
        assertFalse(ex.getMessage().contains(secret));
        assertTrue(ex.getMessage().contains("401"));
        assertEquals(401, ex.getHttpStatus());
    }

    @Test
    void throwsOnBlankProviderReply() {
        AiHttpTransport transport = (url, headers, body, timeout) ->
                new AiHttpTransport.HttpResult(
                        200,
                        """
                        {
                          "choices": [
                            {
                              "message": {
                                "role": "assistant",
                                "content": "   \\n\\t  "
                              }
                            }
                          ]
                        }
                        """
                );
        AiLlmClient client = new AiLlmClient(transport, objectMapper);

        assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.OPENROUTER,
                        null,
                        "sk-or-valid",
                        "deepseek/deepseek-chat",
                        List.of(new AiLlmMessage("user", "hi"))
                )));
    }

    @Test
    void truncatesLongProviderErrorDetailsAndWiresSpringBeans() {
        String secret = "AIzaVerySecretKey";
        String longError = "Error with " + secret + ": " + "x".repeat(500);
        AiHttpTransport transport = (url, headers, body, timeout) ->
                new AiHttpTransport.HttpResult(500, longError);
        AiLlmClient client = new AiLlmClient(transport, objectMapper);

        AiLlmException ex = assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.GEMINI,
                        null,
                        secret,
                        null,
                        List.of(new AiLlmMessage("user", "hi"))
                )));

        assertFalse(ex.getMessage().contains(secret));
        assertTrue(ex.getMessage().contains("[REDACTED]"));
        String prefix = "Provider returned HTTP 500: ";
        assertTrue(ex.getMessage().startsWith(prefix));
        assertTrue(ex.getMessage().length() - prefix.length() <= 300);

        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext()) {
            ctx.registerBean(ObjectMapper.class, () -> JsonMapper.builder().build());
            ctx.scan("com.arcx.ctfplatform.support.llm");
            ctx.refresh();
            AiLlmClient wired = ctx.getBean(AiLlmClient.class);
            assertTrue(ctx.getBean(AiHttpTransport.class) instanceof AiHttpTransport.DefaultAiHttpTransport);
            assertEquals(AiLlmClient.class, wired.getClass());
        }
    }

    @Test
    void sanitizesApiKeyAndDropsCauseWhenTransportThrowsAiLlmException() {
        String secret = "sk-or-transport-secret-777";
        AiHttpTransport transport = (url, headers, body, timeout) -> {
            throw new AiLlmException("Upstream failure for Bearer " + secret, 502);
        };
        AiLlmClient client = new AiLlmClient(transport, objectMapper);

        AiLlmException ex = assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.OPENROUTER,
                        null,
                        secret,
                        "deepseek/deepseek-chat",
                        List.of(new AiLlmMessage("user", "hi"))
                )));

        assertFalse(ex.getMessage().contains(secret));
        assertTrue(ex.getMessage().contains("[REDACTED]"));
        assertNull(ex.getCause());
        assertEquals(502, ex.getHttpStatus());
    }

    @Test
    void rejectsControlCharactersInApiKeyAndHeaderErrorsDoNotLeakSecret() {
        String dirtyKey = "sk-or-line1\r\nline2";
        AiLlmClient client = new AiLlmClient((url, headers, body, timeout) ->
                new AiHttpTransport.HttpResult(200, "{}"), objectMapper);

        IllegalArgumentException argEx = assertThrows(IllegalArgumentException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.OPENROUTER,
                        null,
                        dirtyKey,
                        "deepseek/deepseek-chat",
                        List.of(new AiLlmMessage("user", "hi"))
                )));
        assertFalse(argEx.getMessage().contains("sk-or-"));

        AiHttpTransport defaultTransport = new AiHttpTransport.DefaultAiHttpTransport();
        AiLlmException headerEx = assertThrows(AiLlmException.class, () ->
                defaultTransport.postJson(
                        "https://openrouter.ai/api/v1/chat/completions",
                        Map.of("Authorization", "Bearer " + dirtyKey),
                        "{}",
                        Duration.ofSeconds(5)
                ));
        assertEquals(400, headerEx.getHttpStatus());
        assertFalse(headerEx.getMessage().contains("sk-or-"));
        assertNull(headerEx.getCause());
    }

    @Test
    void excludesGeminiThoughtPartsAndPreservesNormalTextParts() {
        AiHttpTransport mixedTransport = (url, headers, jsonBody, requestTimeout) ->
                new AiHttpTransport.HttpResult(
                        200,
                        """
                        {
                          "candidates": [
                            {
                              "content": {
                                "role": "model",
                                "parts": [
                                  {"thought": true, "text": "Внутреннее рассуждение, которое нельзя показывать"},
                                  {"thought": false, "text": "Полезный "},
                                  {"text": "ответ студенту"}
                                ]
                              }
                            }
                          ]
                        }
                        """
                );

        AiLlmClient mixedClient = new AiLlmClient(mixedTransport, objectMapper);
        String reply = mixedClient.complete(new AiLlmRequest(
                AiProvider.GEMINI,
                null,
                "AIzaTestKey123",
                "gemini-2.5-flash",
                List.of(new AiLlmMessage("user", "Помоги разобраться"))
        ));

        assertEquals("Полезный ответ студенту", reply);
        assertFalse(reply.contains("Внутреннее рассуждение"));

        AiHttpTransport onlyThoughtsTransport = (url, headers, jsonBody, requestTimeout) ->
                new AiHttpTransport.HttpResult(
                        200,
                        """
                        {
                          "candidates": [
                            {
                              "content": {
                                "role": "model",
                                "parts": [
                                  {"thought": true, "text": "Только мысли без ответа"}
                                ]
                              }
                            }
                          ]
                        }
                        """
                );

        AiLlmClient thoughtOnlyClient = new AiLlmClient(onlyThoughtsTransport, objectMapper);
        assertThrows(AiLlmException.class, () ->
                thoughtOnlyClient.complete(new AiLlmRequest(
                        AiProvider.GEMINI,
                        null,
                        "AIzaTestKey123",
                        "gemini-2.5-flash",
                        List.of(new AiLlmMessage("user", "Привет"))
                )));
    }

    @Test
    void sendsDefaultMaxTokensAndCustomMaxTokensForOpenRouterAndGemini() throws Exception {
        List<String> capturedBodies = new ArrayList<>();
        AiHttpTransport transport = (url, headers, jsonBody, requestTimeout) -> {
            capturedBodies.add(jsonBody);
            if (url.contains("generativelanguage")) {
                return new AiHttpTransport.HttpResult(
                        200,
                        "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"}]}}]}"
                );
            }
            return new AiHttpTransport.HttpResult(
                    200,
                    "{\"choices\":[{\"message\":{\"content\":\"ok\"}}]}"
            );
        };

        AiLlmClient client = new AiLlmClient(transport, objectMapper);
        client.complete(new AiLlmRequest(
                AiProvider.OPENROUTER,
                null,
                "sk-or-test",
                "deepseek/deepseek-chat",
                List.of(new AiLlmMessage("user", "Привет"))
        ));
        client.complete(new AiLlmRequest(
                AiProvider.OPENROUTER,
                null,
                "sk-or-test",
                "deepseek/deepseek-chat",
                List.of(new AiLlmMessage("user", "Пинг")),
                128
        ));
        client.complete(new AiLlmRequest(
                AiProvider.GEMINI,
                null,
                "AIzaTest",
                "gemini-2.5-flash-lite",
                List.of(new AiLlmMessage("user", "Привет"))
        ));
        client.complete(new AiLlmRequest(
                AiProvider.GEMINI,
                null,
                "AIzaTest",
                "gemini-2.5-flash-lite",
                List.of(new AiLlmMessage("user", "Пинг")),
                128
        ));

        JsonNode openRouterDefault = objectMapper.readTree(capturedBodies.get(0));
        JsonNode openRouterCustom = objectMapper.readTree(capturedBodies.get(1));
        JsonNode geminiDefault = objectMapper.readTree(capturedBodies.get(2));
        JsonNode geminiCustom = objectMapper.readTree(capturedBodies.get(3));

        assertEquals(1536, openRouterDefault.path("max_tokens").asInt());
        assertEquals(128, openRouterCustom.path("max_tokens").asInt());
        assertEquals(1536, geminiDefault.path("generationConfig").path("maxOutputTokens").asInt());
        assertEquals(128, geminiCustom.path("generationConfig").path("maxOutputTokens").asInt());
    }

    @Test
    void extractsJsonErrorMessageWithoutRawWrapperAndRedactsApiKey() {
        String secret = "sk-secret-123";
        AiHttpTransport transport = (url, headers, jsonBody, requestTimeout) ->
                new AiHttpTransport.HttpResult(
                        402,
                        "{\"error\":{\"message\":\"This request's maximum cost exceeds your limit for key "
                                + secret + "\"}}"
                );

        AiLlmClient client = new AiLlmClient(transport, objectMapper);
        AiLlmException ex = assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(
                        AiProvider.OPENROUTER,
                        null,
                        secret,
                        "deepseek/deepseek-chat",
                        List.of(new AiLlmMessage("user", "Привет"))
                )));

        assertEquals(402, ex.getHttpStatus());
        assertEquals(
                "Provider returned HTTP 402: This request's maximum cost exceeds your limit for key [REDACTED]",
                ex.getMessage()
        );
    }
}
