package com.arcx.ctfplatform.academic.controller;

import com.arcx.ctfplatform.academic.dto.CourseSettingsResponse;
import com.arcx.ctfplatform.academic.dto.UpdateCourseSettingsRequest;
import com.arcx.ctfplatform.academic.service.CourseSettingsService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GradingSettingsControllerTest {

    @Mock
    private CourseSettingsService courseSettingsService;

    @Mock
    private LeaderboardService leaderboardService;

    @Test
    void getSettingsReturnsCurrentCourseSettings() {
        GradingSettingsController controller = new GradingSettingsController(courseSettingsService, leaderboardService);
        Instant now = Instant.now();
        when(courseSettingsService.getSettings()).thenReturn(new CourseSettingsResponse(40, now));

        ResponseEntity<CourseSettingsResponse> response = controller.getSettings();

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().ctfNorm()).isEqualTo(40);
        assertThat(response.getBody().updatedAt()).isEqualTo(now);
    }

    @Test
    void updateSettingsUpdatesNormAndBroadcastsLeaderboardUpdate() {
        GradingSettingsController controller = new GradingSettingsController(courseSettingsService, leaderboardService);
        User admin = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();
        Instant now = Instant.now();
        when(courseSettingsService.updateCtfNorm(150, admin)).thenReturn(new CourseSettingsResponse(150, now));

        ResponseEntity<CourseSettingsResponse> response =
                controller.updateSettings(new UpdateCourseSettingsRequest(150), admin);

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().ctfNorm()).isEqualTo(150);
        verify(leaderboardService).broadcastUpdate();
    }
}
