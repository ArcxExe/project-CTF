package com.arcx.ctfplatform.academic.util;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class AcademicYearUtilTest {

    @Test
    void academicYearStartsInSeptember() {
        assertThat(AcademicYearUtil.current(LocalDate.of(2026, 8, 31))).isEqualTo("2025/2026");
        assertThat(AcademicYearUtil.current(LocalDate.of(2026, 9, 1))).isEqualTo("2026/2027");
        assertThat(AcademicYearUtil.current(LocalDate.of(2027, 1, 15))).isEqualTo("2026/2027");
    }

    @Test
    void validatesFormat() {
        assertThat(AcademicYearUtil.isValid("2025/2026")).isTrue();
        assertThat(AcademicYearUtil.isValid("2025/2027")).isFalse();
        assertThat(AcademicYearUtil.isValid("2025-2026")).isFalse();
        assertThat(AcademicYearUtil.isValid(null)).isFalse();
    }
}
