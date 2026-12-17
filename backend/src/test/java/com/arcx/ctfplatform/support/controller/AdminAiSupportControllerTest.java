package com.arcx.ctfplatform.support.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsResponse;
import com.arcx.ctfplatform.support.dto.AdminAiSupportSettingsUpdateRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportStatsDto;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestRequest;
import com.arcx.ctfplatform.support.dto.AdminAiSupportTestResponse;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.service.AiSupportDefaults;
import com.arcx.ctfplatform.support.service.AiSupportSettingsService;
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

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class AdminAiSupportControllerTest {

    @Mock
    private AiSupportSettingsService settingsService;

    private MockMvc mockMvc;
    private ObjectMapper objectMapper;
    private User adminUser;

    @BeforeEach
    void setUp() {
        adminUser = User.builder()
                .id(UUID.randomUUID())
                .username("admin")
                .email("admin@example.com")
                .passwordHash("hash")
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();

        objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

        AdminAiSupportController controller = new AdminAiSupportController(settingsService);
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
                        return adminUser;
                    }
                })
                .build();
    }

    @Test
    void getSettingsReturns200AndSerializedPayload() throws Exception {
        Instant now = Instant.parse("2026-12-17T12:00:00Z");
        AdminAiSupportSettingsResponse response = new AdminAiSupportSettingsResponse(
                true,
                AiProvider.OPENROUTER,
                null,
                true,
                "sk-o***1234",
                "openai/gpt-4o-mini",
                "Помогай студентам",
                true,
                true,
                true,
                false,
                30,
                10,
                2000,
                6000,
                now,
                "Базовая системная инструкция",
                AiSupportDefaults.providerDefaults(),
                new AdminAiSupportStatsDto(5, 42, 3, null, null)
        );

        when(settingsService.getAdminSettings()).thenReturn(response);

        mockMvc.perform(get("/api/admin/ai-support/settings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.provider").value("OPENROUTER"))
                .andExpect(jsonPath("$.hasApiKey").value(true))
                .andExpect(jsonPath("$.apiKeyMasked").value("sk-o***1234"))
                .andExpect(jsonPath("$.model").value("openai/gpt-4o-mini"))
                .andExpect(jsonPath("$.includeMaterials").value(false))
                .andExpect(jsonPath("$.dailyMessageLimit").value(30))
                .andExpect(jsonPath("$.providerDefaults.OPENROUTER").value("deepseek/deepseek-chat"))
                .andExpect(jsonPath("$.stats.messagesToday").value(5))
                .andExpect(jsonPath("$.stats.messagesTotal").value(42))
                .andExpect(jsonPath("$.stats.activeUsersToday").value(3));
    }

    @Test
    void updateSettingsReturns200AndPassesActor() throws Exception {
        AdminAiSupportSettingsUpdateRequest request = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENAI_COMPATIBLE,
                "https://llm.example.edu/v1",
                "sk-new-secret-9999",
                false,
                "qwen2.5-instruct",
                "Отвечай кратко и по делу.",
                true,
                true,
                false,
                true,
                50,
                12,
                3000,
                8000
        );

        AdminAiSupportSettingsResponse response = new AdminAiSupportSettingsResponse(
                true,
                AiProvider.OPENAI_COMPATIBLE,
                "https://llm.example.edu/v1",
                true,
                "sk-n***9999",
                "qwen2.5-instruct",
                "Отвечай кратко и по делу.",
                true,
                true,
                false,
                true,
                50,
                12,
                3000,
                8000,
                Instant.parse("2026-12-17T12:05:00Z"),
                "Базовая системная инструкция",
                AiSupportDefaults.providerDefaults(),
                new AdminAiSupportStatsDto(0, 0, 0, null, null)
        );

        when(settingsService.updateSettings(eq(request), eq(adminUser))).thenReturn(response);

        mockMvc.perform(put("/api/admin/ai-support/settings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("OPENAI_COMPATIBLE"))
                .andExpect(jsonPath("$.apiBaseUrl").value("https://llm.example.edu/v1"))
                .andExpect(jsonPath("$.apiKeyMasked").value("sk-n***9999"))
                .andExpect(jsonPath("$.dailyMessageLimit").value(50));

        verify(settingsService).updateSettings(eq(request), eq(adminUser));
    }

    @Test
    void updateSettingsReturns400OnOutOfRangeLimitsAndBlankPrompt() throws Exception {
        AdminAiSupportSettingsUpdateRequest invalidRequest = new AdminAiSupportSettingsUpdateRequest(
                true,
                AiProvider.OPENROUTER,
                null,
                null,
                false,
                "openai/gpt-4o-mini",
                "   ",
                true,
                true,
                true,
                true,
                501,
                41,
                99,
                999
        );

        mockMvc.perform(put("/api/admin/ai-support/settings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.validationErrors.systemPrompt").exists())
                .andExpect(jsonPath("$.validationErrors.dailyMessageLimit").exists())
                .andExpect(jsonPath("$.validationErrors.maxHistoryMessages").exists())
                .andExpect(jsonPath("$.validationErrors.maxMessageLength").exists())
                .andExpect(jsonPath("$.validationErrors.maxContextChars").exists());

        verify(settingsService, never()).updateSettings(any(), any());
    }

    @Test
    void testConnectionReturns200ForDraftPayloadAndEmptyBody() throws Exception {
        AdminAiSupportTestRequest draftRequest = new AdminAiSupportTestRequest(
                AiProvider.GEMINI,
                null,
                "gemini-2.5-flash",
                "AIza-test-key"
        );
        AdminAiSupportTestResponse okResponse = new AdminAiSupportTestResponse(
                true,
                142L,
                "Связь с моделью работает.",
                null
        );

        when(settingsService.testConnection(eq(draftRequest))).thenReturn(okResponse);
        when(settingsService.testConnection(isNull())).thenReturn(
                new AdminAiSupportTestResponse(false, 25L, null, "API-ключ не задан")
        );

        mockMvc.perform(post("/api/admin/ai-support/test")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(draftRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(true))
                .andExpect(jsonPath("$.latencyMs").value(142))
                .andExpect(jsonPath("$.replyPreview").value("Связь с моделью работает."));

        mockMvc.perform(post("/api/admin/ai-support/test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ok").value(false))
                .andExpect(jsonPath("$.error").value("API-ключ не задан"));
    }

    @Test
    void testConnectionReturns400WhenFieldsExceedMaxLength() throws Exception {
        String tooLongUrl = "https://example.com/" + "a".repeat(500);
        AdminAiSupportTestRequest invalidRequest = new AdminAiSupportTestRequest(
                AiProvider.OPENAI_COMPATIBLE,
                tooLongUrl,
                "model",
                "key"
        );

        mockMvc.perform(post("/api/admin/ai-support/test")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.validationErrors.apiBaseUrl").exists());

        verify(settingsService, never()).testConnection(any());
    }

    @Test
    void controllerRequiresAdminOrInstructorRole() {
        PreAuthorize preAuthorize = AdminAiSupportController.class.getAnnotation(PreAuthorize.class);
        assertThat(preAuthorize).isNotNull();
        assertThat(preAuthorize.value()).isEqualTo("hasAnyRole('ADMIN', 'INSTRUCTOR')");
    }
}
