package com.arcx.ctfplatform.academic.repository;

import com.arcx.ctfplatform.academic.entity.CourseSettings;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CourseSettingsRepository extends JpaRepository<CourseSettings, Short> {
}
