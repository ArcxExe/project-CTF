package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.crypto.AiSecretCipher;
import com.arcx.ctfplatform.support.dto.SupportChatStateResponse;
import com.arcx.ctfplatform.support.dto.SupportSendMessageResponse;
import com.arcx.ctfplatform.support.entity.AiChatMessage;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.support.llm.AiLlmClient;
import com.arcx.ctfplatform.support.llm.AiLlmException;
import com.arcx.ctfplatform.support.llm.AiLlmMessage;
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
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiSupportChatServiceTest {

    private static final Instant FIXED_NOW = Instant.parse("2026-12-17T14:00:00Z");
    private static final String API_KEY = "sk-or-v1-chat-service-secret-1234";

    @Mock
    private AiSupportSettingsRepository settingsRepository;
    @Mock
    private AiChatMessageRepository chatMessageRepository;
    @Mock
    private AiContextBuilder contextBuilder;
    @Mock
    private AiLlmClient aiLlmClient;
    @Mock
    private AuditService auditService;

    private AiSecretCipher secretCipher;
    private TimeProvider timeProvider;
    private AiSupportSettingsService settingsService;
    private AiSupportChatPersistence persistence;
    private AiSupportChatService chatService;
    private User studentUser;
    private List<AiChatMessage> storedMessages;
    private AtomicReference<AiSupportSettings> settingsRef;

    @BeforeEach
    void setUp() {
        secretCipher = new AiSecretCipher("", "unit-test-jwt-secret-key-for-chat-service");
        timeProvider = new TimeProvider(Clock.fixed(FIXED_NOW, ZoneOffset.UTC));
        storedMessages = new ArrayList<>();

        AiSupportSettings initialSettings = AiSupportSettings.builder()
                .id((short) 1)
                .enabled(true)
                .provider(AiProvider.OPENROUTER)
                .model("deepseek/deepseek-chat")
                .apiKeyEncrypted(secretCipher.encrypt(API_KEY))
                .apiKeyMasked(secretCipher.mask(API_KEY))
                .systemPrompt("Помогай студентам.")
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeCtfTasks(true)
                .includeMaterials(true)
                .dailyMessageLimit(30)
                .maxHistoryMessages(10)
                .maxMessageLength(2000)
                .maxContextChars(6000)
                .updatedAt(FIXED_NOW)
                .build();
        settingsRef = new AtomicReference<>(initialSettings);

        lenient().when(settingsRepository.findById((short) 1))
                .thenAnswer(inv -> Optional.ofNullable(settingsRef.get()));
        lenient().when(settingsRepository.save(any(AiSupportSettings.class)))
                .thenAnswer(inv -> {
                    AiSupportSettings updated = inv.getArgument(0);
                    settingsRef.set(updated);
                    return updated;
                });

        lenient().when(chatMessageRepository.save(any(AiChatMessage.class)))
                .thenAnswer(inv -> {
                    AiChatMessage msg = inv.getArgument(0);
                    if (msg.getId() == null) {
                        msg.setId(UUID.randomUUID());
                    }
                    if (msg.getCreatedAt() == null) {
                        msg.setCreatedAt(timeProvider.now());
                    }
                    storedMessages.add(msg);
                    return msg;
                });
        lenient().when(chatMessageRepository.findByUserIdAndClearedAtIsNullOrderByCreatedAtAsc(any(UUID.class)))
                .thenAnswer(inv -> {
                    UUID userId = inv.getArgument(0);
                    return storedMessages.stream()
                            .filter(m -> userId.equals(m.getUserId()) && m.getClearedAt() == null)
                            .sorted(Comparator.comparing(AiChatMessage::getCreatedAt))
                            .toList();
                });
        lenient().when(chatMessageRepository.findByUserIdAndClearedAtIsNullOrderByCreatedAtDesc(any(UUID.class), any(Pageable.class)))
                .thenAnswer(inv -> {
                    UUID userId = inv.getArgument(0);
                    Pageable pageable = inv.getArgument(1);
                    return storedMessages.stream()
                            .filter(m -> userId.equals(m.getUserId()) && m.getClearedAt() == null)
                            .sorted(Comparator.comparing(AiChatMessage::getCreatedAt).reversed())
                            .limit(pageable.getPageSize())
                            .toList();
                });
        lenient().when(chatMessageRepository.countByUserIdAndRoleAndCreatedAtGreaterThanEqual(
                        any(UUID.class), any(AiChatRole.class), any(Instant.class)))
                .thenAnswer(inv -> {
                    UUID userId = inv.getArgument(0);
                    AiChatRole role = inv.getArgument(1);
                    Instant since = inv.getArgument(2);
                    return storedMessages.stream()
                            .filter(m -> userId.equals(m.getUserId())
                                    && m.getRole() == role
                                    && !m.getCreatedAt().isBefore(since))
                            .count();
                });
        lenient().when(chatMessageRepository.softClearActiveByUserId(any(UUID.class), any(Instant.class)))
                .thenAnswer(inv -> {
                    UUID userId = inv.getArgument(0);
                    Instant clearedAt = inv.getArgument(1);
                    int updated = 0;
                    for (AiChatMessage msg : storedMessages) {
                        if (userId.equals(msg.getUserId()) && msg.getClearedAt() == null) {
                            msg.setClearedAt(clearedAt);
                            updated++;
                        }
                    }
                    return updated;
                });

        lenient().when(contextBuilder.buildFullSystemPrompt(any(User.class), any(AiSupportSettings.class)))
                .thenReturn("FULL SYSTEM PROMPT WITH SAFETY GUARD");

        settingsService = new AiSupportSettingsService(
                settingsRepository,
                chatMessageRepository,
                secretCipher,
                aiLlmClient,
                auditService,
                timeProvider
        );
        persistence = new AiSupportChatPersistence(
                settingsRepository,
                chatMessageRepository,
                secretCipher,
                contextBuilder,
                timeProvider
        );
        chatService = new AiSupportChatService(persistence, aiLlmClient, settingsService);

        studentUser = User.builder()
                .id(UUID.randomUUID())
                .username("student_01")
                .email("student01@example.com")
                .passwordHash("hash")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
    }

    @Test
    void returnsDisabledStateWhenNotEnabledOrMissingKey() {
        settingsRef.get().setEnabled(false);

        SupportChatStateResponse disabledState = chatService.getChatState(studentUser);
        assertThat(disabledState.enabled()).isFalse();
        assertThat(disabledState.configured()).isTrue();
        assertThat(disabledState.remainingToday()).isEqualTo(30);
        assertThat(disabledState.dailyLimit()).isEqualTo(30);
        assertThat(disabledState.maxMessageLength()).isEqualTo(2000);

        ResponseStatusException disabledEx = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "Привет"));
        assertThat(disabledEx.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);

        settingsRef.get().setEnabled(true);
        settingsRef.get().setApiKeyEncrypted(null);
        settingsRef.get().setApiKeyMasked(null);

        SupportChatStateResponse unconfiguredState = chatService.getChatState(studentUser);
        assertThat(unconfiguredState.enabled()).isTrue();
        assertThat(unconfiguredState.configured()).isFalse();

        ResponseStatusException unconfiguredEx = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "Привет"));
        assertThat(unconfiguredEx.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        verifyNoInteractions(aiLlmClient);
    }

    @Test
    void sendsMessageSavesExchangeAndDecrementsRemainingToday() {
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.USER)
                .content("Прошлый вопрос")
                .createdAt(FIXED_NOW.minusSeconds(120))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.ASSISTANT)
                .content("Прошлый ответ")
                .provider(AiProvider.OPENROUTER)
                .model("deepseek/deepseek-chat")
                .createdAt(FIXED_NOW.minusSeconds(110))
                .build());

        when(aiLlmClient.complete(any(AiLlmRequest.class))).thenReturn("Вот подробный ответ в Markdown.");

        SupportSendMessageResponse response = chatService.sendMessage(studentUser, "  Как получить оценку 5?  ");

        assertThat(response.userMessage().role()).isEqualTo(AiChatRole.USER);
        assertThat(response.userMessage().content()).isEqualTo("Как получить оценку 5?");
        assertThat(response.assistantMessage().role()).isEqualTo(AiChatRole.ASSISTANT);
        assertThat(response.assistantMessage().content()).isEqualTo("Вот подробный ответ в Markdown.");
        assertThat(response.assistantMessage().provider()).isEqualTo(AiProvider.OPENROUTER);
        assertThat(response.assistantMessage().model()).isEqualTo("deepseek/deepseek-chat");
        assertThat(response.dailyLimit()).isEqualTo(30);
        assertThat(response.remainingToday()).isEqualTo(28);
        assertThat(response.assistantMessage().createdAt()).isAfter(response.userMessage().createdAt());

        ArgumentCaptor<AiLlmRequest> reqCaptor = ArgumentCaptor.forClass(AiLlmRequest.class);
        verify(aiLlmClient).complete(reqCaptor.capture());
        List<AiLlmMessage> sentMessages = reqCaptor.getValue().messages();
        assertThat(sentMessages).hasSize(4);
        assertThat(sentMessages.get(0)).isEqualTo(new AiLlmMessage("system", "FULL SYSTEM PROMPT WITH SAFETY GUARD"));
        assertThat(sentMessages.get(1)).isEqualTo(new AiLlmMessage("user", "Прошлый вопрос"));
        assertThat(sentMessages.get(2)).isEqualTo(new AiLlmMessage("assistant", "Прошлый ответ"));
        assertThat(sentMessages.get(3)).isEqualTo(new AiLlmMessage("user", "Как получить оценку 5?"));

        SupportChatStateResponse stateAfter = chatService.getChatState(studentUser);
        assertThat(stateAfter.messages()).hasSize(4);
        assertThat(stateAfter.remainingToday()).isEqualTo(28);
    }

    @Test
    void clearChatDoesNotResetDailyLimit() {
        settingsRef.get().setDailyMessageLimit(2);
        when(aiLlmClient.complete(any(AiLlmRequest.class)))
                .thenReturn("Ответ 1")
                .thenReturn("Ответ 2");

        SupportSendMessageResponse first = chatService.sendMessage(studentUser, "Вопрос 1");
        assertThat(first.remainingToday()).isEqualTo(1);

        chatService.clearChat(studentUser);

        SupportChatStateResponse afterClear = chatService.getChatState(studentUser);
        assertThat(afterClear.messages()).isEmpty();
        assertThat(afterClear.remainingToday()).isEqualTo(1);

        SupportSendMessageResponse second = chatService.sendMessage(studentUser, "Вопрос 2");
        assertThat(second.remainingToday()).isEqualTo(0);

        ResponseStatusException limitEx = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "Вопрос 3"));
        assertThat(limitEx.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
    }

    @Test
    void rejectsConcurrentRequestAndReleasesLockOnFailure() throws Exception {
        CountDownLatch enteredLlm = new CountDownLatch(1);
        CountDownLatch releaseFirstCall = new CountDownLatch(1);
        AtomicInteger callCount = new AtomicInteger(0);

        when(aiLlmClient.complete(any(AiLlmRequest.class))).thenAnswer(inv -> {
            int attempt = callCount.incrementAndGet();
            if (attempt == 1) {
                enteredLlm.countDown();
                releaseFirstCall.await(5, TimeUnit.SECONDS);
                throw new AiLlmException("Upstream timeout", 504);
            }
            return "Успешный ответ после снятия блокировки";
        });

        try (ExecutorService executor = Executors.newSingleThreadExecutor()) {
            Future<ResponseStatusException> firstFuture = executor.submit(() ->
                    assertThrows(ResponseStatusException.class,
                            () -> chatService.sendMessage(studentUser, "Первый запрос"))
            );

            assertThat(enteredLlm.await(5, TimeUnit.SECONDS)).isTrue();

            ResponseStatusException conflictEx = assertThrows(ResponseStatusException.class,
                    () -> chatService.sendMessage(studentUser, "Второй параллельный запрос"));
            assertThat(conflictEx.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

            releaseFirstCall.countDown();
            ResponseStatusException firstEx = firstFuture.get(5, TimeUnit.SECONDS);
            assertThat(firstEx.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
        }

        SupportSendMessageResponse thirdResponse = chatService.sendMessage(studentUser, "Третий запрос после сбоя");
        assertThat(thirdResponse.assistantMessage().content()).isEqualTo("Успешный ответ после снятия блокировки");
    }

    @Test
    void doesNotSaveMessagesOrConsumeQuotaWhenProviderFails() {
        when(aiLlmClient.complete(any(AiLlmRequest.class)))
                .thenThrow(new AiLlmException("Provider returned HTTP 502: bad gateway", 502));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "Подскажи по заданию"));

        assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(storedMessages).isEmpty();
        verify(chatMessageRepository, never()).save(any(AiChatMessage.class));

        assertThat(settingsRef.get().getLastError()).contains("502");
        assertThat(settingsRef.get().getLastErrorAt()).isEqualTo(FIXED_NOW);

        SupportChatStateResponse state = chatService.getChatState(studentUser);
        assertThat(state.remainingToday()).isEqualTo(30);
        assertThat(state.messages()).isEmpty();
    }

    @Test
    void sendMessageIsNotTransactionalWhilePersistenceMethodsAreTransactional() throws NoSuchMethodException {
        assertThat(AiSupportChatService.class.isAnnotationPresent(Transactional.class)).isFalse();
        Method sendMethod = AiSupportChatService.class.getMethod("sendMessage", User.class, String.class);
        assertThat(sendMethod.isAnnotationPresent(Transactional.class)).isFalse();

        Method loadSnapshot = AiSupportChatPersistence.class.getMethod("loadSendSnapshot", User.class);
        Transactional loadTx = loadSnapshot.getAnnotation(Transactional.class);
        assertThat(loadTx).isNotNull();
        assertThat(loadTx.readOnly()).isTrue();

        Method saveExchange = AiSupportChatPersistence.class.getMethod(
                "saveExchange", UUID.class, String.class, String.class, AiProvider.class, String.class, int.class);
        Transactional saveTx = saveExchange.getAnnotation(Transactional.class);
        assertThat(saveTx).isNotNull();
        assertThat(saveTx.readOnly()).isFalse();
    }

    @Test
    void rejectsBlankAndTooLongMessagesRespectsHistoryLimitAndClearsErrorOnSuccess() {
        settingsRef.get().setMaxMessageLength(120);
        settingsRef.get().setMaxHistoryMessages(2);
        settingsRef.get().setLastError("Previous outage");
        settingsRef.get().setLastErrorAt(FIXED_NOW.minusSeconds(60));

        ResponseStatusException blankEx = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "   \n  "));
        assertThat(blankEx.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseStatusException tooLongEx = assertThrows(ResponseStatusException.class,
                () -> chatService.sendMessage(studentUser, "a".repeat(121)));
        assertThat(tooLongEx.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verifyNoInteractions(aiLlmClient);

        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.USER)
                .content("Старый вопрос 1")
                .createdAt(FIXED_NOW.minusSeconds(400))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.ASSISTANT)
                .content("Старый ответ 1")
                .createdAt(FIXED_NOW.minusSeconds(390))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.USER)
                .content("Недавний вопрос 2")
                .createdAt(FIXED_NOW.minusSeconds(200))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.ASSISTANT)
                .content("Недавний ответ 2")
                .createdAt(FIXED_NOW.minusSeconds(190))
                .build());

        when(aiLlmClient.complete(any(AiLlmRequest.class))).thenReturn("Актуальный ответ");

        SupportSendMessageResponse response = chatService.sendMessage(studentUser, "Новый вопрос");
        assertThat(response.assistantMessage().content()).isEqualTo("Актуальный ответ");
        assertThat(settingsRef.get().getLastError()).isNull();
        assertThat(settingsRef.get().getLastErrorAt()).isNull();

        ArgumentCaptor<AiLlmRequest> captor = ArgumentCaptor.forClass(AiLlmRequest.class);
        verify(aiLlmClient).complete(captor.capture());
        assertThat(captor.getValue().messages()).containsExactly(
                new AiLlmMessage("system", "FULL SYSTEM PROMPT WITH SAFETY GUARD"),
                new AiLlmMessage("user", "Недавний вопрос 2"),
                new AiLlmMessage("assistant", "Недавний ответ 2"),
                new AiLlmMessage("user", "Новый вопрос")
        );
    }

    @Test
    void oddMaxHistoryMessagesDropsLeadingAssistantTurn() {
        settingsRef.get().setMaxHistoryMessages(3);

        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.USER)
                .content("Вопрос 1")
                .createdAt(FIXED_NOW.minusSeconds(400))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.ASSISTANT)
                .content("Ответ 1")
                .createdAt(FIXED_NOW.minusSeconds(390))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.USER)
                .content("Вопрос 2")
                .createdAt(FIXED_NOW.minusSeconds(200))
                .build());
        storedMessages.add(AiChatMessage.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .role(AiChatRole.ASSISTANT)
                .content("Ответ 2")
                .createdAt(FIXED_NOW.minusSeconds(190))
                .build());

        when(aiLlmClient.complete(any(AiLlmRequest.class))).thenReturn("Ответ 3");

        chatService.sendMessage(studentUser, "Вопрос 3");

        ArgumentCaptor<AiLlmRequest> captor = ArgumentCaptor.forClass(AiLlmRequest.class);
        verify(aiLlmClient).complete(captor.capture());
        assertThat(captor.getValue().messages()).containsExactly(
                new AiLlmMessage("system", "FULL SYSTEM PROMPT WITH SAFETY GUARD"),
                new AiLlmMessage("user", "Вопрос 2"),
                new AiLlmMessage("assistant", "Ответ 2"),
                new AiLlmMessage("user", "Вопрос 3")
        );

        settingsRef.get().setMaxHistoryMessages(1);
        AiSupportChatPersistence.SendSnapshot snapshotWithLimitOne = persistence.loadSendSnapshot(studentUser);
        assertThat(snapshotWithLimitOne.historyMessages()).isEmpty();
    }
}
