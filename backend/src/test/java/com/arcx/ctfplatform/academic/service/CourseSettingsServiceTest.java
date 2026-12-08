package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.CourseSettingsResponse;
import com.arcx.ctfplatform.academic.entity.CourseSettings;
import com.arcx.ctfplatform.academic.repository.CourseSettingsRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CourseSettingsServiceTest {

    @Mock
    private CourseSettingsRepository courseSettingsRepository;

    @Mock
    private AuditService auditService;

    @Test
    void getCtfNormReturnsDefault40WhenRowAbsent() {
        CourseSettingsService service = new CourseSettingsService(courseSettingsRepository, auditService);
        when(courseSettingsRepository.findById(CourseSettingsService.SINGLETON_ID)).thenReturn(Optional.empty());

        assertThat(service.getCtfNorm()).isEqualTo(40);
        CourseSettingsResponse resp = service.getSettings();
        assertThat(resp.ctfNorm()).isEqualTo(40);
        assertThat(resp.updatedAt()).isNull();
    }

    @Test
    void getCtfNormReturnsStoredValueWhenPresent() {
        CourseSettingsService service = new CourseSettingsService(courseSettingsRepository, auditService);
        Instant updatedAt = Instant.now();
        when(courseSettingsRepository.findById(CourseSettingsService.SINGLETON_ID))
                .thenReturn(Optional.of(CourseSettings.builder()
                        .id(CourseSettingsService.SINGLETON_ID)
                        .ctfNorm(120)
                        .updatedAt(updatedAt)
                        .build()));

        assertThat(service.getCtfNorm()).isEqualTo(120);
        CourseSettingsResponse resp = service.getSettings();
        assertThat(resp.ctfNorm()).isEqualTo(120);
        assertThat(resp.updatedAt()).isEqualTo(updatedAt);
    }

    @Test
    void updateCtfNormSavesSingletonAndLogsAudit() {
        CourseSettingsService service = new CourseSettingsService(courseSettingsRepository, auditService);
        UUID userId = UUID.randomUUID();
        User actor = User.builder().id(userId).username("instructor1").role(Role.INSTRUCTOR).build();

        when(courseSettingsRepository.findById(CourseSettingsService.SINGLETON_ID))
                .thenReturn(Optional.of(CourseSettings.builder()
                        .id(CourseSettingsService.SINGLETON_ID)
                        .ctfNorm(40)
                        .updatedAt(Instant.now())
                        .build()));
        when(courseSettingsRepository.save(any(CourseSettings.class))).thenAnswer(inv -> inv.getArgument(0));

        CourseSettingsResponse updated = service.updateCtfNorm(250, actor);

        assertThat(updated.ctfNorm()).isEqualTo(250);
        assertThat(updated.updatedAt()).isNotNull();

        ArgumentCaptor<CourseSettings> captor = ArgumentCaptor.forClass(CourseSettings.class);
        verify(courseSettingsRepository).save(captor.capture());
        assertThat(captor.getValue().getId()).isEqualTo(CourseSettingsService.SINGLETON_ID);
        assertThat(captor.getValue().getCtfNorm()).isEqualTo(250);
        assertThat(captor.getValue().getUpdatedBy()).isEqualTo(userId);

        verify(auditService).logEvent(
                eq(userId),
                eq("instructor1"),
                eq("INSTRUCTOR"),
                eq("COURSE_SETTINGS_UPDATE"),
                eq("COURSE_SETTINGS:1"),
                eq("ctfNorm=40"),
                eq("ctfNorm=250"),
                isNull()
        );
    }

    @Test
    void updateCtfNormRejectsInvalidBounds() {
        CourseSettingsService service = new CourseSettingsService(courseSettingsRepository, auditService);

        assertThatThrownBy(() -> service.updateCtfNorm(null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.updateCtfNorm(0, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.updateCtfNorm(-10, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.updateCtfNorm(100001, null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
