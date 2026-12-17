package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.crypto.AiSecretCipher;
import com.arcx.ctfplatform.support.dto.SupportChatMessageDto;
import com.arcx.ctfplatform.support.dto.SupportChatStateResponse;
import com.arcx.ctfplatform.support.dto.SupportSendMessageResponse;
import com.arcx.ctfplatform.support.entity.AiChatMessage;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.support.llm.AiLlmClient;
import com.arcx.ctfplatform.support.llm.AiLlmMessage;
import com.arcx.ctfplatform.support.repository.AiChatMessageRepository;
import com.arcx.ctfplatform.support.repository.AiSupportSettingsRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Transactional persistence helper for AI support chat so external LLM HTTP calls
 * run completely outside any database transaction.
 */
@Service
@RequiredArgsConstructor
public class AiSupportChatPersistence {

    private final AiSupportSettingsRepository settingsRepository;
    private final AiChatMessageRepository chatMessageRepository;
    private final AiSecretCipher secretCipher;
    private final AiContextBuilder contextBuilder;
    private final TimeProvider timeProvider;

    @Transactional(readOnly = true)
    public SupportChatStateResponse loadChatState(User currentUser) {
        UUID userId = requireUserId(currentUser);
        AiSupportSettings settings = settingsRepository.findById(AiSupportSettingsService.SINGLETON_ID)
                .orElseGet(() -> AiSupportSettingsService.defaultSettings(timeProvider.now()));

        boolean enabled = settings.isEnabled();
        boolean configured = AiSupportSettingsService.isConfigured(settings);
        int dailyLimit = settings.getDailyMessageLimit();
        int maxMessageLength = settings.getMaxMessageLength();

        List<SupportChatMessageDto> messages = chatMessageRepository
                .findByUserIdAndClearedAtIsNullOrderByCreatedAtAsc(userId)
                .stream()
                .map(SupportChatMessageDto::from)
                .toList();

        Instant startOfUtcDay = timeProvider.now().truncatedTo(ChronoUnit.DAYS);
        long usedToday = chatMessageRepository.countByUserIdAndRoleAndCreatedAtGreaterThanEqual(
                userId, AiChatRole.USER, startOfUtcDay);
        int remainingToday = (int) Math.max(0L, dailyLimit - usedToday);

        return new SupportChatStateResponse(
                enabled,
                configured,
                messages,
                remainingToday,
                dailyLimit,
                maxMessageLength
        );
    }

    @Transactional(readOnly = true)
    public SendSnapshot loadSendSnapshot(User currentUser) {
        UUID userId = requireUserId(currentUser);
        AiSupportSettings settings = settingsRepository.findById(AiSupportSettingsService.SINGLETON_ID)
                .orElse(null);

        if (settings == null || !settings.isEnabled() || !AiSupportSettingsService.isConfigured(settings)) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "ИИ-поддержка сейчас отключена или не настроена"
            );
        }

        String apiKey;
        try {
            apiKey = secretCipher.decrypt(settings.getApiKeyEncrypted());
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "ИИ-поддержка не настроена: некорректный API-ключ"
            );
        }
        if (apiKey == null || apiKey.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "ИИ-поддержка сейчас отключена или не настроена"
            );
        }

        String apiBaseUrl = null;
        if (settings.getProvider() == AiProvider.OPENAI_COMPATIBLE) {
            try {
                apiBaseUrl = AiLlmClient.validateCustomBaseUrl(settings.getApiBaseUrl());
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "ИИ-поддержка не настроена: некорректный URL провайдера"
                );
            }
        }

        Instant startOfUtcDay = timeProvider.now().truncatedTo(ChronoUnit.DAYS);
        long usedToday = chatMessageRepository.countByUserIdAndRoleAndCreatedAtGreaterThanEqual(
                userId, AiChatRole.USER, startOfUtcDay);
        int dailyLimit = settings.getDailyMessageLimit();
        if (usedToday >= dailyLimit) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Дневной лимит сообщений (" + dailyLimit + ") исчерпан. Попробуйте завтра."
            );
        }

        List<AiLlmMessage> history = loadRecentHistory(userId, settings.getMaxHistoryMessages());
        String fullSystemPrompt = contextBuilder.buildFullSystemPrompt(currentUser, settings);
        String model = (settings.getModel() != null && !settings.getModel().isBlank())
                ? settings.getModel().trim()
                : settings.getProvider().defaultModel();

        return new SendSnapshot(
                settings.getProvider(),
                apiBaseUrl,
                apiKey,
                model,
                fullSystemPrompt,
                history,
                settings.getMaxMessageLength(),
                dailyLimit
        );
    }

    @Transactional
    public SupportSendMessageResponse saveExchange(
            UUID userId,
            String userContent,
            String assistantContent,
            AiProvider provider,
            String model,
            int dailyLimit
    ) {
        Instant userCreatedAt = timeProvider.now();
        Instant assistantCreatedAt = userCreatedAt.plusMillis(1);

        AiChatMessage userEntity = AiChatMessage.builder()
                .userId(userId)
                .role(AiChatRole.USER)
                .content(userContent)
                .createdAt(userCreatedAt)
                .build();
        AiChatMessage savedUser = chatMessageRepository.save(userEntity);
        if (savedUser == null) {
            savedUser = userEntity;
        }

        AiChatMessage assistantEntity = AiChatMessage.builder()
                .userId(userId)
                .role(AiChatRole.ASSISTANT)
                .content(assistantContent)
                .provider(provider)
                .model(model)
                .createdAt(assistantCreatedAt)
                .build();
        AiChatMessage savedAssistant = chatMessageRepository.save(assistantEntity);
        if (savedAssistant == null) {
            savedAssistant = assistantEntity;
        }

        Instant startOfUtcDay = userCreatedAt.truncatedTo(ChronoUnit.DAYS);
        long usedToday = chatMessageRepository.countByUserIdAndRoleAndCreatedAtGreaterThanEqual(
                userId, AiChatRole.USER, startOfUtcDay);
        int effectiveDailyLimit = settingsRepository.findById(AiSupportSettingsService.SINGLETON_ID)
                .map(AiSupportSettings::getDailyMessageLimit)
                .orElse(dailyLimit);
        int remainingToday = (int) Math.max(0L, effectiveDailyLimit - usedToday);

        return new SupportSendMessageResponse(
                SupportChatMessageDto.from(savedUser),
                SupportChatMessageDto.from(savedAssistant),
                remainingToday,
                effectiveDailyLimit
        );
    }

    @Transactional
    public void clearChat(User currentUser) {
        UUID userId = requireUserId(currentUser);
        chatMessageRepository.softClearActiveByUserId(userId, timeProvider.now());
    }

    private List<AiLlmMessage> loadRecentHistory(UUID userId, int maxHistoryMessages) {
        if (maxHistoryMessages <= 0) {
            return List.of();
        }
        List<AiChatMessage> recentDesc = chatMessageRepository
                .findByUserIdAndClearedAtIsNullOrderByCreatedAtDesc(userId, PageRequest.of(0, maxHistoryMessages));
        if (recentDesc == null || recentDesc.isEmpty()) {
            return List.of();
        }
        List<AiLlmMessage> chronological = new ArrayList<>(recentDesc.size());
        for (int i = recentDesc.size() - 1; i >= 0; i--) {
            AiChatMessage msg = recentDesc.get(i);
            if (msg == null || msg.getContent() == null || msg.getContent().isBlank()) {
                continue;
            }
            String role = msg.getRole() == AiChatRole.ASSISTANT ? "assistant" : "user";
            chronological.add(new AiLlmMessage(role, msg.getContent()));
        }
        int firstUserIdx = 0;
        while (firstUserIdx < chronological.size() && "assistant".equals(chronological.get(firstUserIdx).role())) {
            firstUserIdx++;
        }
        return firstUserIdx == 0
                ? List.copyOf(chronological)
                : List.copyOf(chronological.subList(firstUserIdx, chronological.size()));
    }

    private static UUID requireUserId(User currentUser) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Требуется авторизация");
        }
        return currentUser.getId();
    }

    /**
     * Immutable snapshot of settings, system prompt, and recent chat history needed for an LLM request.
     */
    public record SendSnapshot(
            AiProvider provider,
            String apiBaseUrl,
            String apiKey,
            String model,
            String fullSystemPrompt,
            List<AiLlmMessage> historyMessages,
            int maxMessageLength,
            int dailyLimit
    ) {
    }
}
