package com.arcx.ctfplatform.notifications.controller;

import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.notifications.dto.NotificationDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPageResponse;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.service.NotificationService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class NotificationControllerTest {

    @Mock
    private NotificationService notificationService;

    private User currentUser;
    private MockMvc mockMvc;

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

        mockMvc = MockMvcBuilders.standaloneSetup(new NotificationController(notificationService))
                .setCustomArgumentResolvers(principalResolver)
                .setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))
                .build();
    }

    @Test
    void listReturnsPagedNotificationsForAuthenticatedUser() throws Exception {
        UUID nid = UUID.randomUUID();
        NotificationDto dto = new NotificationDto(
                nid,
                NotificationType.SCORE_ADJUSTMENT,
                "Изменение баллов: +5",
                "Бонус",
                "/participant/profile",
                false,
                Instant.parse("2026-12-26T05:00:00Z")
        );
        when(notificationService.getForUser(currentUser.getId(), true, 1, 10))
                .thenReturn(new NotificationPageResponse(List.of(dto), 2L, 11L, 2, 1));

        mockMvc.perform(get("/api/notifications")
                        .param("unreadOnly", "true")
                        .param("page", "1")
                        .param("size", "10")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value(nid.toString()))
                .andExpect(jsonPath("$.items[0].type").value("SCORE_ADJUSTMENT"))
                .andExpect(jsonPath("$.items[0].read").value(false))
                .andExpect(jsonPath("$.unreadCount").value(2))
                .andExpect(jsonPath("$.totalElements").value(11))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.page").value(1));
    }

    @Test
    void unreadCountReturnsCount() throws Exception {
        when(notificationService.getUnreadCount(currentUser.getId())).thenReturn(7L);

        mockMvc.perform(get("/api/notifications/unread-count"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(7));
    }

    @Test
    void markAsReadReturnsUpdatedOr404ForForeignNotification() throws Exception {
        UUID ownId = UUID.randomUUID();
        UUID foreignId = UUID.randomUUID();
        NotificationDto updated = new NotificationDto(
                ownId,
                NotificationType.QUIZ_REVIEWED,
                "Тест проверен",
                "Итоговый балл: 10.0",
                "/participant/test",
                true,
                Instant.now()
        );
        when(notificationService.markAsRead(currentUser.getId(), ownId)).thenReturn(updated);
        when(notificationService.markAsRead(currentUser.getId(), foreignId))
                .thenThrow(new NoSuchElementException("Notification not found"));

        mockMvc.perform(patch("/api/notifications/{id}/read", ownId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true));

        mockMvc.perform(patch("/api/notifications/{id}/read", foreignId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Уведомление не найдено"));
    }

    @Test
    void markAllAsReadReturnsUpdatedCount() throws Exception {
        when(notificationService.markAllAsRead(currentUser.getId())).thenReturn(5);
        when(notificationService.getUnreadCount(currentUser.getId())).thenReturn(0L);

        mockMvc.perform(post("/api/notifications/read-all"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updated").value(5))
                .andExpect(jsonPath("$.unreadCount").value(0));
    }

    @Test
    void unauthenticatedPrincipalIsRejected() throws Exception {
        currentUser = null;

        mockMvc.perform(get("/api/notifications/unread-count"))
                .andExpect(status().isForbidden());
    }

    @Test
    void deleteAndClearReadEndpointsWork() throws Exception {
        UUID id = UUID.randomUUID();
        when(notificationService.clearRead(currentUser.getId()))
                .thenReturn(new com.arcx.ctfplatform.notifications.dto.ClearReadResponse(2, 1L));

        mockMvc.perform(delete("/api/notifications/{id}", id))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/notifications/read"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(2))
                .andExpect(jsonPath("$.unreadCount").value(1));
    }
}
