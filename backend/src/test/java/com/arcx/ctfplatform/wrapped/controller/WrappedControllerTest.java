package com.arcx.ctfplatform.wrapped.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigUpdateRequest;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedStatusDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedTelegramSendResponse;
import com.arcx.ctfplatform.wrapped.service.WrappedConfigService;
import com.arcx.ctfplatform.wrapped.service.WrappedService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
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
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class WrappedControllerTest {

    @Mock
    private WrappedService wrappedService;
    @Mock
    private WrappedConfigService wrappedConfigService;

    private User currentUser;
    private MockMvc studentMvc;
    private MockMvc adminMvc;

    @BeforeEach
    void setUp() {
        currentUser = User.builder()
                .id(UUID.randomUUID())
                .username("student1")
                .email("s1@example.com")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        HandlerMethodArgumentResolver principalResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                        && parameter.getParameterType().equals(User.class);
            }

            @Override
            public Object resolveArgument(
                    MethodParameter parameter,
                    ModelAndViewContainer mavContainer,
                    NativeWebRequest webRequest,
                    WebDataBinderFactory binderFactory
            ) {
                return currentUser;
            }
        };

        GlobalExceptionHandler exceptionHandler = new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC()));
        studentMvc = MockMvcBuilders.standaloneSetup(new WrappedController(wrappedService))
                .setCustomArgumentResolvers(principalResolver)
                .setControllerAdvice(exceptionHandler)
                .build();
        adminMvc = MockMvcBuilders.standaloneSetup(new AdminWrappedController(wrappedService, wrappedConfigService))
                .setCustomArgumentResolvers(principalResolver)
                .setControllerAdvice(exceptionHandler)
                .build();
    }

    @Test
    void roleAnnotationsEnforceStudentAndAdminBoundaries() {
        PreAuthorize studentAuth = WrappedController.class.getAnnotation(PreAuthorize.class);
        assertThat(studentAuth).isNotNull();
        assertThat(studentAuth.value()).isEqualTo("hasRole('STUDENT')");

        PreAuthorize adminAuth = AdminWrappedController.class.getAnnotation(PreAuthorize.class);
        assertThat(adminAuth).isNotNull();
        assertThat(adminAuth.value()).isEqualTo("hasAnyRole('ADMIN', 'INSTRUCTOR')");
    }

    @Test
    void studentEndpointsReturn200_400_403_429() throws Exception {
        when(wrappedService.getStatus(currentUser))
                .thenReturn(new WrappedStatusDto(true, true, "Осень 2026", true));
        studentMvc.perform(get("/api/wrapped/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.showBanner").value(true))
                .andExpect(jsonPath("$.periodTitle").value("Осень 2026"))
                .andExpect(jsonPath("$.telegramLinked").value(true));

        UUID studentId = UUID.randomUUID();
        WrappedReportDto report = minimalReport(studentId);
        when(wrappedService.getMyWrapped(currentUser)).thenReturn(report);
        studentMvc.perform(get("/api/wrapped/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studentId").value(studentId.toString()))
                .andExpect(jsonPath("$.periodTitle").value("Осень 2026"));

        when(wrappedService.getMyWrapped(currentUser))
                .thenThrow(new AccessDeniedException("Итоги семестра недоступны"));
        studentMvc.perform(get("/api/wrapped/me"))
                .andExpect(status().isForbidden());

        doThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сначала привяжите Telegram в настройках уведомлений"))
                .when(wrappedService).sendToTelegram(currentUser);
        studentMvc.perform(post("/api/wrapped/me/send-telegram"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Сначала привяжите Telegram в настройках уведомлений"));

        doReturn(new WrappedTelegramSendResponse(false, 125L, "Подождите 125 сек."))
                .when(wrappedService).sendToTelegram(currentUser);
        studentMvc.perform(post("/api/wrapped/me/send-telegram"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "125"))
                .andExpect(jsonPath("$.queued").value(false))
                .andExpect(jsonPath("$.retryAfterSeconds").value(125));

        doReturn(new WrappedTelegramSendResponse(true, 0L, "Сводка отправлена в Telegram"))
                .when(wrappedService).sendToTelegram(currentUser);
        studentMvc.perform(post("/api/wrapped/me/send-telegram"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.queued").value(true))
                .andExpect(jsonPath("$.retryAfterSeconds").value(0));
    }

    @Test
    void adminEndpointsServeConfigHallOfFameAndStudentPreview() throws Exception {
        currentUser = User.builder()
                .id(UUID.randomUUID())
                .username("admin")
                .email("admin@example.com")
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();

        Instant now = Instant.parse("2026-12-27T12:00:00Z");
        WrappedConfigDto config = new WrappedConfigDto(
                true, "Осень 2026", null, null, "ALL", List.of(), List.of(), true, true, "Привет!", now
        );
        when(wrappedConfigService.getConfig()).thenReturn(config);
        adminMvc.perform(get("/api/admin/wrapped/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.periodTitle").value("Осень 2026"));

        when(wrappedConfigService.updateConfig(any(WrappedConfigUpdateRequest.class), eq(currentUser)))
                .thenReturn(config);
        adminMvc.perform(put("/api/admin/wrapped/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "enabled": true,
                                  "periodTitle": "Осень 2026",
                                  "visibilityScope": "ALL",
                                  "targetFlowIds": [],
                                  "targetGroupIds": [],
                                  "includeCasino": true,
                                  "showDashboardBanner": true,
                                  "teacherNote": "Привет!"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibilityScope").value("ALL"));

        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        WrappedHallOfFameDto hof = new WrappedHallOfFameDto(
                "Осень 2026", null, null, true, flowId, groupId, 3,
                new WrappedHallOfFameDto.SummaryStatsDto(10, 2, 18, 75.0, 80.0, 30, 5),
                List.of(), now
        );
        when(wrappedService.getHallOfFame(flowId, groupId)).thenReturn(hof);
        adminMvc.perform(get("/api/admin/wrapped/hall-of-fame")
                        .param("flowId", flowId.toString())
                        .param("groupId", groupId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studentsCount").value(3))
                .andExpect(jsonPath("$.summary.totalFirstBloods").value(2));

        UUID studentId = UUID.randomUUID();
        when(wrappedService.getStudentWrappedForAdmin(studentId)).thenReturn(minimalReport(studentId));
        adminMvc.perform(get("/api/admin/wrapped/students/{studentId}", studentId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studentId").value(studentId.toString()));
    }

    private static WrappedReportDto minimalReport(UUID studentId) {
        return new WrappedReportDto(
                studentId, "Иванов Иван", "ИВТ-101", "Осень 2026", null, null, null,
                Instant.parse("2026-12-27T12:00:00Z"),
                null, null, null, null, null, null, null, List.of(), null
        );
    }
}
