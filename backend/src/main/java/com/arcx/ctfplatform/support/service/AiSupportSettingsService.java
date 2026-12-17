package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.crypto.AiSecretCipher;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsResponse;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsUpdateRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportStatsDto;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestResponse;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.support.llm.AiLlmClient;
import com.arcx.ctfplatform.support.llm.AiLlmMessage;
import com.arcx.ctfplatform.support.llm.AiLlmRequest;
import com.arcx.ctfplatform.support.repository.AiChatMessageRepository;
import com.arcx.ctfplatform.support.repository.AiSupportSettingsRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * Manages AI support provider configuration, secret masking/encryption,
 * admin connectivity testing, and usage statistics.
 */
@Service
@RequiredArgsConstructor
public class AiSupportSettingsService {

    static final short SINGLETON_ID = 1;
    static final int DEFAULT_DAILY_LIMIT = 30;
    static final int DEFAULT_MAX_HISTORY = 10;
    static final int DEFAULT_MAX_MESSAGE_LENGTH = 2000;
    static final int DEFAULT_MAX_CONTEXT_CHARS = 6000;

    private static final int MAX_MODEL_LENGTH = 150;
    private static final int MAX_BASE_URL_LENGTH = 500;
    private static final int MAX_API_KEY_LENGTH = 1000;
    private static final int MAX_SYSTEM_PROMPT_LENGTH = 16000;
    private static final int MAX_LAST_ERROR_LENGTH = 1000;
    private static final int MAX_REPLY_PREVIEW_LENGTH = 200;
    private static final String REDACTED = "[REDACTED]";

    private final AiSupportSettingsRepository settingsRepository;
    private final AiChatMessageRepository chatMessageRepository;
    private final AiSecretCipher secretCipher;
    private final AiLlmClient aiLlmClient;
    private final AuditService auditService;
    private final TimeProvider timeProvider;

    @Transactional(readOnly = true)
    public AdminAiSupportSettingsResponse getAdminSettings() {
        AiSupportSettings settings = loadOrInitSettings();
        return toResponse(settings, loadStats(settings));
    }

    @Transactional
    public AdminAiSupportSettingsResponse updateSettings(AdminAiSupportSettingsUpdateRequest req, User actor) {
        validateUpdateRequest(req);

        String trimmedPrompt = req.systemPrompt().trim();
        String normalizedModel = resolveModelForUpdate(req.provider(), req.model());
        String normalizedBaseUrl = resolveBaseUrlForUpdate(req.provider(), req.apiBaseUrl());

        AiSupportSettings settings = loadOrInitSettings();
        String oldAuditSummary = formatAuditSnapshot(settings);

        boolean hasNewKey = req.apiKey() != null && !req.apiKey().isBlank();
        String trimmedNewKey = null;
        if (hasNewKey) {
            trimmedNewKey = req.apiKey().trim();
            if (trimmedNewKey.length() > MAX_API_KEY_LENGTH) {
                throw badRequest("API-токен не должен превышать 1000 символов");
            }
            if (containsControlChars(trimmedNewKey)) {
                throw badRequest("API-токен содержит недопустимые управляющие символы");
            }
        }

        boolean willHaveKey = hasNewKey || (!req.clearApiKey() && hasStoredKey(settings));
        if (req.enabled() && !willHaveKey) {
            throw badRequest("Для включения ИИ-поддержки необходимо указать API-ключ");
        }

        if (hasNewKey) {
            settings.setApiKeyEncrypted(secretCipher.encrypt(trimmedNewKey));
            settings.setApiKeyMasked(secretCipher.mask(trimmedNewKey));
        } else if (req.clearApiKey()) {
            settings.setApiKeyEncrypted(null);
            settings.setApiKeyMasked(null);
        }

        settings.setEnabled(req.enabled());
        settings.setProvider(req.provider());
        settings.setApiBaseUrl(normalizedBaseUrl);
        settings.setModel(normalizedModel);
        settings.setSystemPrompt(trimmedPrompt);
        settings.setIncludeStudentProgress(req.includeStudentProgress());
        settings.setIncludeGradingScale(req.includeGradingScale());
        settings.setIncludeCtfTasks(req.includeCtfTasks());
        settings.setIncludeMaterials(req.includeMaterials());
        settings.setDailyMessageLimit(req.dailyMessageLimit());
        settings.setMaxHistoryMessages(req.maxHistoryMessages());
        settings.setMaxMessageLength(req.maxMessageLength());
        settings.setMaxContextChars(req.maxContextChars());
        settings.setUpdatedBy(actor != null ? actor.getId() : null);
        settings.setUpdatedAt(timeProvider.now());

        AiSupportSettings saved = settingsRepository.save(settings);
        if (saved == null) {
            saved = settings;
        }

        logSettingsAudit(actor, oldAuditSummary, formatAuditSnapshot(saved));
        return toResponse(saved, loadStats(saved));
    }

    /**
     * Executes a live connectivity test against the draft or saved provider configuration
     * outside any database transaction.
     */
    public AdminAiSupportTestResponse testConnection(AdminAiSupportTestRequest req) {
        AiSupportSettings settings = loadOrInitSettings();
        AiProvider provider = (req != null && req.provider() != null)
                ? req.provider()
                : settings.getProvider();
        if (provider == null) {
            return new AdminAiSupportTestResponse(false, 0L, null, "Провайдер ИИ не указан");
        }

        String model = resolveModelForTest(provider, req, settings);
        String baseUrl;
        if (provider == AiProvider.OPENAI_COMPATIBLE) {
            String rawBaseUrl = (req != null && req.apiBaseUrl() != null)
                    ? req.apiBaseUrl()
                    : settings.getApiBaseUrl();
            try {
                baseUrl = AiLlmClient.validateCustomBaseUrl(rawBaseUrl);
            } catch (IllegalArgumentException ex) {
                return new AdminAiSupportTestResponse(false, 0L, null, ex.getMessage());
            }
        } else {
            baseUrl = null;
        }

        String apiKey;
        if (req != null && req.apiKey() != null && !req.apiKey().isBlank()) {
            apiKey = req.apiKey().trim();
        } else if (hasStoredKey(settings)) {
            try {
                apiKey = secretCipher.decrypt(settings.getApiKeyEncrypted());
            } catch (RuntimeException ex) {
                return new AdminAiSupportTestResponse(false, 0L, null, "Не удалось расшифровать сохранённый API-ключ");
            }
        } else {
            return new AdminAiSupportTestResponse(false, 0L, null, "API-ключ не задан");
        }

        long startedNanos = System.nanoTime();
        try {
            String reply = aiLlmClient.complete(new AiLlmRequest(
                    provider,
                    baseUrl,
                    apiKey,
                    model,
                    List.of(
                            new AiLlmMessage("system", "You are a connectivity check helper. Reply briefly."),
                            new AiLlmMessage("user", "Ответь коротко: связь с моделью работает.")
                    ),
                    AiLlmClient.TEST_MAX_TOKENS
            ));
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
            clearProviderError();
            return new AdminAiSupportTestResponse(true, latencyMs, truncateText(reply, MAX_REPLY_PREVIEW_LENGTH), null);
        } catch (Exception ex) {
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
            String safeError = sanitizeSecretFromMessage(ex.getMessage(), apiKey);
            if (safeError.isEmpty()) {
                String exceptionName = ex.getClass().getSimpleName();
                safeError = exceptionName.isEmpty()
                        ? "Ошибка при проверке подключения к LLM-провайдеру"
                        : "Ошибка при проверке подключения (" + exceptionName + ")";
            }
            return new AdminAiSupportTestResponse(false, latencyMs, null, safeError);
        }
    }

    @Transactional
    public void recordProviderError(String message) {
        String normalized = truncateText(
                sanitizeSecretFromMessage(message, null),
                MAX_LAST_ERROR_LENGTH
        );
        if (normalized.isEmpty()) {
            normalized = "Ошибка обращения к LLM-провайдеру";
        }
        String finalMessage = normalized;
        settingsRepository.findById(SINGLETON_ID).ifPresent(settings -> {
            settings.setLastError(finalMessage);
            settings.setLastErrorAt(timeProvider.now());
            settingsRepository.save(settings);
        });
    }

    @Transactional
    public void clearProviderError() {
        settingsRepository.findById(SINGLETON_ID).ifPresent(settings -> {
            if (settings.getLastError() != null || settings.getLastErrorAt() != null) {
                settings.setLastError(null);
                settings.setLastErrorAt(null);
                settingsRepository.save(settings);
            }
        });
    }

    static AiSupportSettings defaultSettings(Instant now) {
        return AiSupportSettings.builder()
                .id(SINGLETON_ID)
                .enabled(false)
                .provider(AiProvider.OPENROUTER)
                .model(AiProvider.OPENROUTER.defaultModel())
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeCtfTasks(true)
                .includeMaterials(true)
                .dailyMessageLimit(DEFAULT_DAILY_LIMIT)
                .maxHistoryMessages(DEFAULT_MAX_HISTORY)
                .maxMessageLength(DEFAULT_MAX_MESSAGE_LENGTH)
                .maxContextChars(DEFAULT_MAX_CONTEXT_CHARS)
                .updatedAt(now)
                .build();
    }

    static boolean hasStoredKey(AiSupportSettings settings) {
        return settings != null
                && settings.getApiKeyEncrypted() != null
                && !settings.getApiKeyEncrypted().isBlank();
    }

    static boolean isConfigured(AiSupportSettings settings) {
        if (!hasStoredKey(settings) || settings.getProvider() == null) {
            return false;
        }
        if (settings.getProvider() == AiProvider.OPENAI_COMPATIBLE) {
            if (settings.getApiBaseUrl() == null || settings.getApiBaseUrl().isBlank()) {
                return false;
            }
            try {
                AiLlmClient.validateCustomBaseUrl(settings.getApiBaseUrl());
            } catch (IllegalArgumentException ex) {
                return false;
            }
        }
        return true;
    }

    static String sanitizeSecretFromMessage(String rawMessage, String apiKey) {
        if (rawMessage == null) {
            return "";
        }
        String sanitized = rawMessage;
        if (apiKey != null && !apiKey.isBlank()) {
            String trimmed = apiKey.trim();
            sanitized = sanitized.replace(apiKey, REDACTED);
            sanitized = sanitized.replace(trimmed, REDACTED);
            String encoded = URLEncoder.encode(trimmed, StandardCharsets.UTF_8);
            if (!encoded.equals(trimmed)) {
                sanitized = sanitized.replace(encoded, REDACTED);
            }
        }
        return sanitized.replaceAll("\\s+", " ").trim();
    }

    private AiSupportSettings loadOrInitSettings() {
        return settingsRepository.findById(SINGLETON_ID)
                .orElseGet(() -> defaultSettings(timeProvider.now()));
    }

    private AdminAiSupportStatsDto loadStats(AiSupportSettings settings) {
        Instant startOfUtcDay = timeProvider.now().truncatedTo(ChronoUnit.DAYS);
        long messagesToday = chatMessageRepository.countByRoleAndCreatedAtGreaterThanEqual(
                AiChatRole.USER, startOfUtcDay);
        long messagesTotal = chatMessageRepository.countByRole(AiChatRole.USER);
        long activeUsersToday = chatMessageRepository.countDistinctUsersByRoleAndCreatedAtGreaterThanEqual(
                AiChatRole.USER, startOfUtcDay);
        return new AdminAiSupportStatsDto(
                messagesToday,
                messagesTotal,
                activeUsersToday,
                settings.getLastError(),
                settings.getLastErrorAt()
        );
    }

    private AdminAiSupportSettingsResponse toResponse(AiSupportSettings settings, AdminAiSupportStatsDto stats) {
        boolean hasKey = hasStoredKey(settings);
        String prompt = (settings.getSystemPrompt() != null && !settings.getSystemPrompt().isBlank())
                ? settings.getSystemPrompt()
                : AiSupportDefaults.DEFAULT_SYSTEM_PROMPT;
        String model = (settings.getModel() != null && !settings.getModel().isBlank())
                ? settings.getModel()
                : settings.getProvider().defaultModel();
        return new AdminAiSupportSettingsResponse(
                settings.isEnabled(),
                settings.getProvider(),
                settings.getApiBaseUrl(),
                hasKey,
                hasKey ? settings.getApiKeyMasked() : null,
                model,
                prompt,
                settings.isIncludeStudentProgress(),
                settings.isIncludeGradingScale(),
                settings.isIncludeCtfTasks(),
                settings.isIncludeMaterials(),
                settings.getDailyMessageLimit(),
                settings.getMaxHistoryMessages(),
                settings.getMaxMessageLength(),
                settings.getMaxContextChars(),
                settings.getUpdatedAt(),
                AiSupportDefaults.DEFAULT_SYSTEM_PROMPT,
                AiSupportDefaults.providerDefaults(),
                stats
        );
    }

    private void validateUpdateRequest(AdminAiSupportSettingsUpdateRequest req) {
        if (req == null || req.provider() == null) {
            throw badRequest("Провайдер ИИ обязателен");
        }
        if (req.systemPrompt() == null || req.systemPrompt().isBlank()) {
            throw badRequest("Системная инструкция обязательна");
        }
        if (req.systemPrompt().trim().length() > MAX_SYSTEM_PROMPT_LENGTH) {
            throw badRequest("Системная инструкция не должна превышать 16000 символов");
        }
        validateRange(req.dailyMessageLimit(), 1, 500, "Дневной лимит сообщений должен быть от 1 до 500");
        validateRange(req.maxHistoryMessages(), 0, 40, "Лимит истории сообщений должен быть от 0 до 40");
        validateRange(req.maxMessageLength(), 100, 8000, "Максимальная длина сообщения должна быть от 100 до 8000");
        validateRange(req.maxContextChars(), 1000, 24000, "Бюджет контекста должен быть от 1000 до 24000");
    }

    private static void validateRange(Integer value, int min, int max, String errorMessage) {
        if (value == null || value < min || value > max) {
            throw badRequest(errorMessage);
        }
    }

    private static String resolveModelForUpdate(AiProvider provider, String rawModel) {
        String model = (rawModel == null || rawModel.isBlank())
                ? provider.defaultModel()
                : rawModel.trim();
        if (model.length() > MAX_MODEL_LENGTH) {
            throw badRequest("Название модели не должно превышать 150 символов");
        }
        return model;
    }

    private static String resolveBaseUrlForUpdate(AiProvider provider, String rawBaseUrl) {
        if (provider != AiProvider.OPENAI_COMPATIBLE) {
            return null;
        }
        String normalized;
        try {
            normalized = AiLlmClient.validateCustomBaseUrl(rawBaseUrl);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage(), ex);
        }
        if (normalized.length() > MAX_BASE_URL_LENGTH) {
            throw badRequest("URL API не должен превышать 500 символов");
        }
        return normalized;
    }

    private static String resolveModelForTest(
            AiProvider provider,
            AdminAiSupportTestRequest req,
            AiSupportSettings settings
    ) {
        if (req != null && req.model() != null && !req.model().isBlank()) {
            return req.model().trim();
        }
        if (settings.getProvider() == provider && settings.getModel() != null && !settings.getModel().isBlank()) {
            return settings.getModel().trim();
        }
        return provider.defaultModel();
    }

    private void logSettingsAudit(User actor, String oldAuditSummary, String newAuditSummary) {
        if (auditService == null) {
            return;
        }
        UUID actorId = actor != null ? actor.getId() : null;
        String username = (actor != null && actor.getUsername() != null) ? actor.getUsername() : "SYSTEM";
        String role = (actor != null && actor.getRole() != null) ? actor.getRole().name() : null;
        auditService.logEvent(
                actorId,
                username,
                role,
                "AI_SUPPORT_SETTINGS_UPDATED",
                "ai_support_settings",
                oldAuditSummary,
                newAuditSummary,
                null
        );
    }

    private static String formatAuditSnapshot(AiSupportSettings s) {
        if (s == null) {
            return null;
        }
        boolean hasKey = hasStoredKey(s);
        int promptLen = s.getSystemPrompt() != null ? s.getSystemPrompt().length() : 0;
        return "enabled=" + s.isEnabled()
                + ", provider=" + s.getProvider()
                + ", apiBaseUrl=" + s.getApiBaseUrl()
                + ", model=" + s.getModel()
                + ", hasApiKey=" + hasKey
                + ", apiKeyMasked=" + (hasKey ? s.getApiKeyMasked() : null)
                + ", includeStudentProgress=" + s.isIncludeStudentProgress()
                + ", includeGradingScale=" + s.isIncludeGradingScale()
                + ", includeCtfTasks=" + s.isIncludeCtfTasks()
                + ", includeMaterials=" + s.isIncludeMaterials()
                + ", dailyMessageLimit=" + s.getDailyMessageLimit()
                + ", maxHistoryMessages=" + s.getMaxHistoryMessages()
                + ", maxMessageLength=" + s.getMaxMessageLength()
                + ", maxContextChars=" + s.getMaxContextChars()
                + ", systemPromptLength=" + promptLen;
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

    private static String truncateText(String value, int maxLen) {
        if (value == null) {
            return "";
        }
        String trimmed = value.trim();
        if (trimmed.length() <= maxLen) {
            return trimmed;
        }
        return trimmed.substring(0, maxLen - 3) + "...";
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
