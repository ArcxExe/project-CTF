package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.support.dto.SupportChatStateResponse;
import com.arcx.ctfplatform.support.dto.SupportSendMessageResponse;
import com.arcx.ctfplatform.support.llm.AiLlmClient;
import com.arcx.ctfplatform.support.llm.AiLlmException;
import com.arcx.ctfplatform.support.llm.AiLlmMessage;
import com.arcx.ctfplatform.support.llm.AiLlmRequest;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Orchestrates student AI support chat without holding a database transaction
 * while calling external LLM providers.
 */
@Service
@RequiredArgsConstructor
public class AiSupportChatService {

    private static final String PROVIDER_UNAVAILABLE_MESSAGE =
            "ИИ-помощник временно недоступен, попробуйте позже";

    private final AiSupportChatPersistence persistence;
    private final AiLlmClient aiLlmClient;
    private final AiSupportSettingsService settingsService;
    private final Set<UUID> inFlightUsers = ConcurrentHashMap.newKeySet();

    public SupportChatStateResponse getChatState(User currentUser) {
        return persistence.loadChatState(currentUser);
    }

    public SupportSendMessageResponse sendMessage(User currentUser, String rawContent) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Требуется авторизация");
        }

        String content = rawContent == null ? "" : rawContent.trim();
        if (content.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сообщение не может быть пустым");
        }

        UUID userId = currentUser.getId();
        if (!inFlightUsers.add(userId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Дождитесь ответа на предыдущее сообщение"
            );
        }

        try {
            AiSupportChatPersistence.SendSnapshot snapshot = persistence.loadSendSnapshot(currentUser);
            if (content.length() > snapshot.maxMessageLength()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Сообщение не должно превышать " + snapshot.maxMessageLength() + " символов"
                );
            }

            List<AiLlmMessage> llmMessages = buildLlmMessages(snapshot, content);
            String reply = completeOutsideTransaction(snapshot, llmMessages);

            SupportSendMessageResponse response = persistence.saveExchange(
                    userId,
                    content,
                    reply,
                    snapshot.provider(),
                    snapshot.model(),
                    snapshot.dailyLimit()
            );
            settingsService.clearProviderError();
            return response;
        } finally {
            inFlightUsers.remove(userId);
        }
    }

    public void clearChat(User currentUser) {
        persistence.clearChat(currentUser);
    }

    private static List<AiLlmMessage> buildLlmMessages(
            AiSupportChatPersistence.SendSnapshot snapshot,
            String userContent
    ) {
        List<AiLlmMessage> history = snapshot.historyMessages();
        List<AiLlmMessage> messages = new ArrayList<>(2 + history.size());
        messages.add(new AiLlmMessage("system", snapshot.fullSystemPrompt()));
        messages.addAll(history);
        messages.add(new AiLlmMessage("user", userContent));
        return messages;
    }

    private String completeOutsideTransaction(
            AiSupportChatPersistence.SendSnapshot snapshot,
            List<AiLlmMessage> llmMessages
    ) {
        try {
            String reply = aiLlmClient.complete(new AiLlmRequest(
                    snapshot.provider(),
                    snapshot.apiBaseUrl(),
                    snapshot.apiKey(),
                    snapshot.model(),
                    llmMessages
            ));
            if (reply == null || reply.isBlank()) {
                settingsService.recordProviderError("LLM provider returned an empty response");
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, PROVIDER_UNAVAILABLE_MESSAGE);
            }
            return reply.trim();
        } catch (AiLlmException ex) {
            String safeError = AiSupportSettingsService.sanitizeSecretFromMessage(
                    ex.getMessage(), snapshot.apiKey());
            settingsService.recordProviderError(safeError);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, PROVIDER_UNAVAILABLE_MESSAGE, ex);
        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            String safeError = AiSupportSettingsService.sanitizeSecretFromMessage(
                    ex.getMessage(), snapshot.apiKey());
            settingsService.recordProviderError(safeError);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, PROVIDER_UNAVAILABLE_MESSAGE, ex);
        }
    }
}
