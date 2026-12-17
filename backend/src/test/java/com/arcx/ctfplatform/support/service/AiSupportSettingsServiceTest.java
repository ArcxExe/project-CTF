package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.crypto.AiSecretCipher;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsResponse;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsUpdateRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestResponse;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.support.llm.AiLlmClient;
import com.arcx.ctfplatform.support.llm.AiLlmException;
import com.arcx.ctfplatform.support.llm.AiLlmRequest;
import com.arcx.ctfplatform.support.repository.AiChatMessageRepository;
import com.arcx.ctfplatform.support.repository.AiSupportSettingsRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiSupportSettingsServiceTest {

    private static final Instant FIXED_NOW = Instant.parse("2026-12-17T12:34:56Z");
    private static final Instant START_OF_DAY = Instant.parse("2026-12-17T00:00:00Z");

    @Mock
    private AiSupportSettingsRepository settingsRepository;
    @Mock
    private AiChatMessageRepository chatMessageRepository;
    @Mock
    private AiLlmClient aiLlmClient;
    @Mock
    private AuditService auditService;

    private AiSecretCipher secretCipher;
    private TimeProvider timeProvider;
    private AiSupportSettingsService service;
    private User adminUser;

    @BeforeEach
    void setUp() {
        secretCipher = new AiSecretCipher("", "unit-test-jwt-secret-key-for-support-service");
        timeProvider = new TimeProvider(Clock.fixed(FIXED_NOW, ZoneOffset.UTC));
        service = new AiSupportSettingsService(
                settingsRepository,
                chatMessageRepository,
                secretCipher,
                aiLlmClient,
                auditService,
                timeProvider
        );
        adminUser = User.builder()
                .id(UUID.randomUUID())
                .username("admin_user")
                .email("admin@example.com")
                .passwordHash("hash")
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();

        lenient().when(settingsRepository.save(any(AiSupportSettings.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(chatMessageRepository.countByRoleAndCreatedAtGreaterThanEqual(AiChatRole.USER, START_OF_DAY))
                .thenReturn(4L);
        lenient().when(chatMessageRepository.countByRole(AiChatRole.USER))
                .thenReturn(25L);
        lenient().when(chatMessageRepository.countDistinctUsersByRoleAndCreatedAtGreaterThanEqual(AiChatRole.USER, START_OF_DAY))
                .thenReturn(2L);
    }

    @Test
    void keepsExistingApiKeyWhenUpdateLeavesApiKeyBlank() {
        String existingKey = "sk-or-v1-existing-secret-9876";
        String encrypted = secretCipher.encrypt(existingKey);
        String masked = secretCipher.mask(existingKey);

        AiSupportSettings existing = defaultSettingsBuilder()
                .enabled(false)
                .provider(AiProvider.OPENROUTER)
                .apiKeyEncrypted(encrypted)
                .apiKeyMasked(masked)
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportSettingsUpdateRequest req = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.GEMINI,
                "https://ignored-custom-url.example/v1",
                "   ",
                false,
                "gemini-2.5-flash-lite",
                "Помогай студентам с вопросами по CTF.",
                true,
                true,
                false,
                true,
                40,
                12,
                2500,
                8000
        );

        AdminAiSupportSettingsResponse response = service.updateSettings(req, adminUser);

        assertThat(response.enabled()).isTrue();
        assertThat(response.provider()).isEqualTo(AiProvider.GEMINI);
        assertThat(response.apiBaseUrl()).isNull();
        assertThat(response.hasApiKey()).isTrue();
        assertThat(response.apiKeyMasked()).isEqualTo(masked);
        assertThat(existing.getApiKeyEncrypted()).isEqualTo(encrypted);
        assertThat(secretCipher.decrypt(existing.getApiKeyEncrypted())).isEqualTo(existingKey);
        assertThat(response.stats().messagesToday()).isEqualTo(4L);
        assertThat(response.stats().messagesTotal()).isEqualTo(25L);
        assertThat(response.stats().activeUsersToday()).isEqualTo(2L);
    }

    @Test
    void rejectsEnablingWhenClearingApiKeyWithoutReplacement() {
        String existingKey = "sk-or-v1-existing-secret-1111";
        AiSupportSettings existing = defaultSettingsBuilder()
                .enabled(true)
                .apiKeyEncrypted(secretCipher.encrypt(existingKey))
                .apiKeyMasked(secretCipher.mask(existingKey))
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportSettingsUpdateRequest req = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENROUTER,
                null,
                null,
                true,
                "deepseek/deepseek-chat",
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                true,
                true,
                true,
                true,
                30,
                10,
                2000,
                6000
        );

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.updateSettings(req, adminUser));

        assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(settingsRepository, never()).save(any());
        verify(auditService, never()).logEvent(any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void rejectsOpenAiCompatibleWithoutValidBaseUrl() {
        AdminAiSupportSettingsUpdateRequest blankUrlReq = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENAI_COMPATIBLE,
                "   ",
                null,
                false,
                "gpt-4o-mini",
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                true,
                true,
                true,
                true,
                30,
                10,
                2000,
                6000
        );

        ResponseStatusException blankEx = assertThrows(ResponseStatusException.class,
                () -> service.updateSettings(blankUrlReq, adminUser));
        assertThat(blankEx.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        AdminAiSupportSettingsUpdateRequest badSchemeReq = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENAI_COMPATIBLE,
                "ftp://ollama.local/v1",
                null,
                false,
                "gpt-4o-mini",
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                true,
                true,
                true,
                true,
                30,
                10,
                2000,
                6000
        );

        ResponseStatusException schemeEx = assertThrows(ResponseStatusException.class,
                () -> service.updateSettings(badSchemeReq, adminUser));
        assertThat(schemeEx.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(settingsRepository, never()).save(any());
    }

    @Test
    void allowsClearingApiKeyWhenDisablingSupportAndDefaultsBlankModel() {
        String existingKey = "sk-or-v1-existing-secret-3333";
        AiSupportSettings existing = defaultSettingsBuilder()
                .enabled(true)
                .apiKeyEncrypted(secretCipher.encrypt(existingKey))
                .apiKeyMasked(secretCipher.mask(existingKey))
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportSettingsUpdateRequest req = new AdminAiSupportSettingsUpdateRequest(
                false,
                AiProvider.OPENROUTER,
                null,
                null,
                true,
                "   ",
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                true,
                true,
                true,
                true,
                30,
                10,
                2000,
                6000
        );

        AdminAiSupportSettingsResponse response = service.updateSettings(req, adminUser);

        assertThat(response.enabled()).isFalse();
        assertThat(response.hasApiKey()).isFalse();
        assertThat(response.apiKeyMasked()).isNull();
        assertThat(response.model()).isEqualTo(AiProvider.OPENROUTER.defaultModel());
        assertThat(existing.getApiKeyEncrypted()).isNull();
        assertThat(existing.getApiKeyMasked()).isNull();
    }

    @Test
    void masksKeyAndLogsAuditWithoutPlaintextSecret() {
        String rawSecret = "sk-or-v1-super-secret-value-5678";
        AiSupportSettings existing = defaultSettingsBuilder().build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportSettingsUpdateRequest req = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENAI_COMPATIBLE,
                "http://localhost:11434/v1///",
                "  " + rawSecret + "  ",
                false,
                "llama3.2",
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                true,
                false,
                true,
                false,
                20,
                8,
                1500,
                5000
        );

        AdminAiSupportSettingsResponse response = service.updateSettings(req, adminUser);

        assertThat(response.hasApiKey()).isTrue();
        assertThat(response.apiKeyMasked()).isEqualTo("sk-o...5678");
        assertThat(response.apiBaseUrl()).isEqualTo("http://localhost:11434/v1");
        assertThat(existing.getApiKeyEncrypted()).isNotEqualTo(rawSecret);
        assertThat(secretCipher.decrypt(existing.getApiKeyEncrypted())).isEqualTo(rawSecret);

        ArgumentCaptor<String> actionCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> targetCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> oldValCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> newValCaptor = ArgumentCaptor.forClass(String.class);
        verify(auditService).logEvent(
                eq(adminUser.getId()),
                eq(adminUser.getUsername()),
                eq("ADMIN"),
                actionCaptor.capture(),
                targetCaptor.capture(),
                oldValCaptor.capture(),
                newValCaptor.capture(),
                eq(null)
        );

        assertThat(actionCaptor.getValue()).isEqualTo("AI_SUPPORT_SETTINGS_UPDATED");
        assertThat(targetCaptor.getValue()).isEqualTo("ai_support_settings");
        assertThat(oldValCaptor.getValue()).doesNotContain(rawSecret);
        assertThat(newValCaptor.getValue()).doesNotContain(rawSecret);
        assertThat(newValCaptor.getValue()).contains("sk-o...5678");
        assertThat(newValCaptor.getValue()).doesNotContain(existing.getApiKeyEncrypted());
    }

    @Test
    void testConnectionUsesStoredKeyWhenRequestKeyOmittedAndClearsLastErrorOnSuccess() {
        String storedKey = "AIzaStoredGeminiKey9999";
        AiSupportSettings existing = defaultSettingsBuilder()
                .enabled(true)
                .provider(AiProvider.GEMINI)
                .model("gemini-2.5-flash-lite")
                .apiKeyEncrypted(secretCipher.encrypt(storedKey))
                .apiKeyMasked(secretCipher.mask(storedKey))
                .lastError("Provider returned HTTP 503")
                .lastErrorAt(FIXED_NOW.minusSeconds(120))
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));
        when(aiLlmClient.complete(any(AiLlmRequest.class))).thenReturn("Соединение установлено.");

        AdminAiSupportTestResponse result = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.GEMINI, null, "gemini-2.5-flash-lite", "   ")
        );

        assertThat(result.ok()).isTrue();
        assertThat(result.latencyMs()).isGreaterThanOrEqualTo(0L);
        assertThat(result.replyPreview()).isEqualTo("Соединение установлено.");
        assertThat(result.error()).isNull();

        ArgumentCaptor<AiLlmRequest> llmCaptor = ArgumentCaptor.forClass(AiLlmRequest.class);
        verify(aiLlmClient).complete(llmCaptor.capture());
        assertThat(llmCaptor.getValue().provider()).isEqualTo(AiProvider.GEMINI);
        assertThat(llmCaptor.getValue().apiKey()).isEqualTo(storedKey);
        assertThat(llmCaptor.getValue().model()).isEqualTo("gemini-2.5-flash-lite");
        assertThat(llmCaptor.getValue().maxTokens()).isEqualTo(128);

        assertThat(existing.getLastError()).isNull();
        assertThat(existing.getLastErrorAt()).isNull();
        verify(settingsRepository).save(existing);
    }

    @Test
    void testConnectionReturnsFailureWithoutLeakingDraftKeyWhenProviderFails() {
        String draftSecret = "sk-or-draft-failure-secret-0001";
        AiSupportSettings existing = defaultSettingsBuilder().build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));
        when(aiLlmClient.complete(any(AiLlmRequest.class)))
                .thenThrow(new AiLlmException("Provider returned HTTP 401: invalid Bearer " + draftSecret, 401));

        AdminAiSupportTestResponse result = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.OPENROUTER, null, "deepseek/deepseek-chat", draftSecret)
        );

        assertThat(result.ok()).isFalse();
        assertThat(result.replyPreview()).isNull();
        assertThat(result.error()).doesNotContain(draftSecret);
        assertThat(result.error()).contains("401");
    }

    @Test
    void getAdminSettingsExposesDefaultsAndStatsWithoutSecrets() {
        String secret = "sk-or-v1-read-test-4321";
        AiSupportSettings existing = defaultSettingsBuilder()
                .enabled(true)
                .provider(AiProvider.OPENROUTER)
                .apiKeyEncrypted(secretCipher.encrypt(secret))
                .apiKeyMasked(secretCipher.mask(secret))
                .lastError("Timed out")
                .lastErrorAt(FIXED_NOW.minusSeconds(30))
                .updatedAt(FIXED_NOW)
                .build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportSettingsResponse response = service.getAdminSettings();

        assertThat(response.enabled()).isTrue();
        assertThat(response.hasApiKey()).isTrue();
        assertThat(response.apiKeyMasked()).isEqualTo("sk-o...4321");
        assertThat(response.defaultSystemPrompt()).isEqualTo(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT);
        assertThat(response.providerDefaults()).containsAllEntriesOf(AiSupportDefaults.providerDefaults());
        assertThat(response.stats().messagesToday()).isEqualTo(4L);
        assertThat(response.stats().messagesTotal()).isEqualTo(25L);
        assertThat(response.stats().activeUsersToday()).isEqualTo(2L);
        assertThat(response.stats().lastError()).isEqualTo("Timed out");
        assertThat(response.stats().lastErrorAt()).isEqualTo(FIXED_NOW.minusSeconds(30));
    }

    @Test
    void recordProviderErrorNormalizesAndTruncatesAndTestRejectsMissingKeyOrInvalidBaseUrl() {
        AiSupportSettings existing = defaultSettingsBuilder().build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        AdminAiSupportTestResponse noKey = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.OPENROUTER, null, null, null)
        );
        assertThat(noKey.ok()).isFalse();
        assertThat(noKey.error()).isNotBlank();

        AdminAiSupportTestResponse badUrl = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.OPENAI_COMPATIBLE, "ftp://bad-host", null, "sk-test")
        );
        assertThat(badUrl.ok()).isFalse();
        assertThat(badUrl.error()).contains("http");

        service.recordProviderError("  line1\nline2  " + "x".repeat(1200));
        assertThat(existing.getLastError()).hasSize(1000);
        assertThat(existing.getLastError()).endsWith("...");
        assertThat(existing.getLastError()).doesNotContain("\n");
        assertThat(existing.getLastErrorAt()).isEqualTo(FIXED_NOW);
    }

    @Test
    void testConnectionCatchesUnexpectedRuntimeExceptionsWithFallbackDiagnostic() {
        String draftSecret = "sk-or-unexpected-secret-5555";
        AiSupportSettings existing = defaultSettingsBuilder().build();
        when(settingsRepository.findById((short) 1)).thenReturn(Optional.of(existing));

        when(aiLlmClient.complete(any(AiLlmRequest.class)))
                .thenThrow(new IllegalStateException((String) null))
                .thenThrow(new RuntimeException("Socket boom with " + draftSecret));

        AdminAiSupportTestResponse nullMsgResult = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.OPENROUTER, null, "deepseek/deepseek-chat", draftSecret)
        );
        assertThat(nullMsgResult.ok()).isFalse();
        assertThat(nullMsgResult.replyPreview()).isNull();
        assertThat(nullMsgResult.error()).isNotBlank();
        assertThat(nullMsgResult.error()).contains("IllegalStateException");

        AdminAiSupportTestResponse secretMsgResult = service.testConnection(
                new AdminAiSupportTestRequest(AiProvider.OPENROUTER, null, "deepseek/deepseek-chat", draftSecret)
        );
        assertThat(secretMsgResult.ok()).isFalse();
        assertThat(secretMsgResult.replyPreview()).isNull();
        assertThat(secretMsgResult.error()).doesNotContain(draftSecret);
        assertThat(secretMsgResult.error()).contains("[REDACTED]");
    }

    private AiSupportSettings.AiSupportSettingsBuilder defaultSettingsBuilder() {
        return AiSupportSettings.builder()
                .id((short) 1)
                .enabled(false)
                .provider(AiProvider.OPENROUTER)
                .model(AiProvider.OPENROUTER.defaultModel())
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeCtfTasks(true)
                .includeMaterials(true)
                .dailyMessageLimit(30)
                .maxHistoryMessages(10)
                .maxMessageLength(2000)
                .maxContextChars(6000)
                .updatedAt(FIXED_NOW);
    }
}
