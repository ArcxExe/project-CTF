package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.CourseSettingsResponse;
import com.arcx.ctfplatform.academic.entity.CourseSettings;
import com.arcx.ctfplatform.academic.repository.CourseSettingsRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.User;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class CourseSettingsService {

    public static final short SINGLETON_ID = 1;
    public static final int DEFAULT_CTF_NORM = 40;
    public static final int MIN_CTF_NORM = 1;
    public static final int MAX_CTF_NORM = 100_000;

    private final CourseSettingsRepository courseSettingsRepository;
    private final AuditService auditService;

    public CourseSettingsService(CourseSettingsRepository courseSettingsRepository) {
        this(courseSettingsRepository, null);
    }

    @Autowired
    public CourseSettingsService(
            CourseSettingsRepository courseSettingsRepository,
            @Autowired(required = false) AuditService auditService
    ) {
        this.courseSettingsRepository = courseSettingsRepository;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public int getCtfNorm() {
        return courseSettingsRepository.findById(SINGLETON_ID)
                .map(CourseSettings::getCtfNorm)
                .filter(norm -> norm != null && norm >= MIN_CTF_NORM)
                .orElse(DEFAULT_CTF_NORM);
    }

    @Transactional(readOnly = true)
    public CourseSettingsResponse getSettings() {
        return courseSettingsRepository.findById(SINGLETON_ID)
                .map(row -> new CourseSettingsResponse(
                        row.getCtfNorm() != null && row.getCtfNorm() >= MIN_CTF_NORM
                                ? row.getCtfNorm()
                                : DEFAULT_CTF_NORM,
                        row.getUpdatedAt()
                ))
                .orElseGet(() -> new CourseSettingsResponse(DEFAULT_CTF_NORM, null));
    }

    @Transactional
    public CourseSettingsResponse updateCtfNorm(Integer ctfNorm, User actor) {
        if (ctfNorm == null || ctfNorm < MIN_CTF_NORM || ctfNorm > MAX_CTF_NORM) {
            throw new IllegalArgumentException("Норматив CTF должен быть целым числом от 1 до 100000");
        }

        CourseSettings settings = courseSettingsRepository.findById(SINGLETON_ID)
                .orElseGet(() -> CourseSettings.builder()
                        .id(SINGLETON_ID)
                        .ctfNorm(DEFAULT_CTF_NORM)
                        .build());

        int oldNorm = settings.getCtfNorm() != null && settings.getCtfNorm() >= MIN_CTF_NORM
                ? settings.getCtfNorm()
                : DEFAULT_CTF_NORM;

        settings.setId(SINGLETON_ID);
        settings.setCtfNorm(ctfNorm);
        settings.setUpdatedBy(actor != null ? actor.getId() : null);
        settings.setUpdatedAt(Instant.now());

        CourseSettings saved = courseSettingsRepository.save(settings);

        if (auditService != null) {
            auditService.logEvent(
                    actor != null ? actor.getId() : null,
                    actor != null ? actor.getUsername() : "ADMIN",
                    actor != null && actor.getRole() != null ? actor.getRole().name() : "ADMIN",
                    "COURSE_SETTINGS_UPDATE",
                    "COURSE_SETTINGS:" + SINGLETON_ID,
                    "ctfNorm=" + oldNorm,
                    "ctfNorm=" + saved.getCtfNorm(),
                    null
            );
        }

        return new CourseSettingsResponse(saved.getCtfNorm(), saved.getUpdatedAt());
    }
}
