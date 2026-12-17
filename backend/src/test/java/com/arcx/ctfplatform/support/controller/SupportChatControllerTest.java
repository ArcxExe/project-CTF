package com.arcx.ctfplatform.support.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.dto.SupportChatMessageDto;
import com.arcx.ctfplatform.support.dto.SupportChatStateResponse;
import com.arcx.ctfplatform.support.dto.SupportSendMessageRequest;
import com.arcx.ctfplatform.support.dto.SupportSendMessageResponse;
import com.arcx.ctfplatform.support.entity.AiChatRole;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.service.AiSupportChatService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class SupportChatControllerTest {

    @Mock
    private AiSupportChatService chatService;

    private MockMvc mockMvc;
    private ObjectMapper objectMapper;
    private User studentUser;

    @BeforeEach
    void setUp() {
        studentUser = User.builder()
                .id(UUID.randomUUID())
                .username("student1")
                .email("student1@example.com")
                .passwordHash("hash")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

        SupportChatController controller = new SupportChatController(chatService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                                && User.class.isAssignableFrom(parameter.getParameterType());
                    }

                    @Override
                    public Object resolveArgument(
                            MethodParameter parameter,
                            ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest,
                            WebDataBinderFactory binderFactory
                    ) {
                        return studentUser;
                    }
                })
                .build();
    }

    @Test
    void getChatStateReturns200AndHistory() throws Exception {
        UUID msgId = UUID.randomUUID();
        SupportChatMessageDto message = new SupportChatMessageDto(
                msgId,
                AiChatRole.ASSISTANT,
                "Привет! Чем помочь по курсу?",
                AiProvider.OPENROUTER,
                "openai/gpt-4o-mini",
                Instant.parse("2026-12-17T11:30:00Z")
        );
        SupportChatStateResponse state = new SupportChatStateResponse(
                true,
                true,
                List.of(message),
                29,
                30,
                2000
        );

        when(chatService.getChatState(eq(studentUser))).thenReturn(state);

        mockMvc.perform(get("/api/support/chat"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.configured").value(true))
                .andExpect(jsonPath("$.remainingToday").value(29))
                .andExpect(jsonPath("$.dailyLimit").value(30))
                .andExpect(jsonPath("$.maxMessageLength").value(2000))
                .andExpect(jsonPath("$.messages[0].id").value(msgId.toString()))
                .andExpect(jsonPath("$.messages[0].role").value("ASSISTANT"))
                .andExpect(jsonPath("$.messages[0].content").value("Привет! Чем помочь по курсу?"));
    }

    @Test
    void sendMessageReturns200AndSerializedExchange() throws Exception {
        UUID userMsgId = UUID.randomUUID();
        UUID assistantMsgId = UUID.randomUUID();
        Instant ts1 = Instant.parse("2026-12-17T12:00:00Z");
        Instant ts2 = Instant.parse("2026-12-17T12:00:01Z");

        SupportSendMessageResponse response = new SupportSendMessageResponse(
                new SupportChatMessageDto(userMsgId, AiChatRole.USER, "Сколько баллов нужно на 5?", null, null, ts1),
                new SupportChatMessageDto(assistantMsgId, AiChatRole.ASSISTANT, "По шкале курса нужно 85 баллов.", AiProvider.OPENROUTER, "openai/gpt-4o-mini", ts2),
                28,
                30
        );

        when(chatService.sendMessage(eq(studentUser), eq("Сколько баллов нужно на 5?")))
                .thenReturn(response);

        mockMvc.perform(post("/api/support/chat/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new SupportSendMessageRequest("Сколько баллов нужно на 5?")
                        )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userMessage.id").value(userMsgId.toString()))
                .andExpect(jsonPath("$.userMessage.role").value("USER"))
                .andExpect(jsonPath("$.assistantMessage.id").value(assistantMsgId.toString()))
                .andExpect(jsonPath("$.assistantMessage.role").value("ASSISTANT"))
                .andExpect(jsonPath("$.assistantMessage.provider").value("OPENROUTER"))
                .andExpect(jsonPath("$.remainingToday").value(28))
                .andExpect(jsonPath("$.dailyLimit").value(30));
    }

    @Test
    void sendMessageReturns400OnBlankOrOversizedContent() throws Exception {
        mockMvc.perform(post("/api/support/chat/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.validationErrors.content").exists());

        String overDtoLimit = "x".repeat(8001);
        mockMvc.perform(post("/api/support/chat/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SupportSendMessageRequest(overDtoLimit))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.validationErrors.content").exists());

        verify(chatService, never()).sendMessage(any(), any());
    }

    @Test
    void sendMessageMapsServiceExceptionsThroughGlobalExceptionHandler() throws Exception {
        when(chatService.sendMessage(eq(studentUser), eq("Вопрос")))
                .thenThrow(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Дневной лимит сообщений (30) исчерпан"));

        mockMvc.perform(post("/api/support/chat/messages")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Вопрос\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.message").value("Дневной лимит сообщений (30) исчерпан"));
    }

    @Test
    void clearChatReturns204AndInvokesService() throws Exception {
        doNothing().when(chatService).clearChat(eq(studentUser));

        mockMvc.perform(delete("/api/support/chat/messages"))
                .andExpect(status().isNoContent());

        verify(chatService).clearChat(eq(studentUser));
    }

    @Test
    void controllerRequiresAuthenticatedUser() {
        PreAuthorize preAuthorize = SupportChatController.class.getAnnotation(PreAuthorize.class);
        assertThat(preAuthorize).isNotNull();
        assertThat(preAuthorize.value()).isEqualTo("isAuthenticated()");
    }
}
