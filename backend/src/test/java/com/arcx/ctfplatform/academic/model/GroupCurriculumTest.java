package com.arcx.ctfplatform.academic.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentKtScore;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class GroupCurriculumTest {

    @Test
    void legacyZeroMaxLabsResolvesToDefaultEightLabs143PointsAndFourKts() {
        AcademicGroup legacyGroup = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("LEGACY-1")
                .maxLabs(0)
                .build();

        GroupCurriculum curriculum = GroupCurriculum.resolve(legacyGroup);

        assertEquals(8, curriculum.labsCount());
        assertEquals(143.0, curriculum.maxLabScore(), 0.001);
        assertEquals(4, curriculum.ktCount());
        assertEquals(100.0, curriculum.defaultTotalKtMax(), 0.001);
        assertTrue(curriculum.hasLab(8));
        assertFalse(curriculum.hasLab(9));
        assertEquals(10.0, curriculum.labConfig(1).maxTotal(), 0.001);
        assertEquals(22.0, curriculum.labConfig(8).maxTotal(), 0.001);
    }

    @Test
    void customFiveLabsAndSixKtsCalculateExactPercentagesAndScores() {
        List<GroupCurriculum.GroupLabConfig> labs = List.of(
                new GroupCurriculum.GroupLabConfig(1, 10.0, 2.0),
                new GroupCurriculum.GroupLabConfig(2, 12.0, 3.0),
                new GroupCurriculum.GroupLabConfig(3, 15.0, 3.0),
                new GroupCurriculum.GroupLabConfig(4, 15.0, 5.0),
                new GroupCurriculum.GroupLabConfig(5, 10.0, 5.0)
        ); // total = 12 + 15 + 18 + 20 + 15 = 80.0
        List<GroupCurriculum.GroupKtConfig> kts = List.of(
                new GroupCurriculum.GroupKtConfig(1, 20.0),
                new GroupCurriculum.GroupKtConfig(2, 20.0),
                new GroupCurriculum.GroupKtConfig(3, 25.0),
                new GroupCurriculum.GroupKtConfig(4, 25.0),
                new GroupCurriculum.GroupKtConfig(5, 30.0),
                new GroupCurriculum.GroupKtConfig(6, 30.0)
        ); // total = 150.0

        AcademicGroup group = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("CUSTOM-1")
                .maxLabs(5)
                .ktCount(6)
                .labConfigs(labs)
                .ktConfigs(kts)
                .build();
        GroupCurriculum curriculum = GroupCurriculum.resolve(group);

        assertEquals(5, curriculum.labsCount());
        assertEquals(80.0, curriculum.maxLabScore(), 0.001);
        assertEquals(6, curriculum.ktCount());
        assertEquals(150.0, curriculum.defaultTotalKtMax(), 0.001);
        assertThrows(IllegalArgumentException.class, () -> curriculum.labConfig(6));

        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .firstName("Test")
                .lastName("Student")
                .kt1(20.0)
                .kt2(20.0)
                .kt3(25.0)
                .kt4(25.0)
                .build();
        Map<Integer, StudentKtScore> extraKt = Map.of(
                5, StudentKtScore.builder().student(student).ktNumber(5).score(30.0).manualOverride(true).build(),
                6, StudentKtScore.builder().student(student).ktNumber(6).score(30.0).manualOverride(true).build()
        );

        KtScoreCalculator.KtMaxProfile profile = KtScoreCalculator.computeMaxProfile(
                List.of(student), List.of(), List.of(), Map.of(), curriculum, Map.of(studentId, extraKt)
        );
        assertEquals(6, profile.ktCount());
        assertEquals(150.0, profile.totalKtMax(), 0.001);
        assertEquals(30.0, profile.maxForSlot(5), 0.001);

        StudentScoreCalculator.StudentMetrics metrics = StudentScoreCalculator.calculateSummedMetrics(
                student,
                80.0,
                true,
                List.of(),
                List.of(),
                Map.of(),
                profile,
                List.of(),
                null,
                StudentScoreCalculator.CompetitionTaskScope.NONE,
                List.of(),
                List.of(),
                null,
                null,
                Optional.empty(),
                40.0,
                curriculum.maxLabScore(),
                curriculum,
                extraKt
        );

        assertEquals(80.0, metrics.totalLab(), 0.001);
        assertEquals(100.0, metrics.lPercent(), 0.001);
        assertEquals(150.0, metrics.ktResult().totalKt(), 0.001);
        assertEquals(100.0, metrics.ktResult().kPercent(), 0.001);
        assertEquals(230.0, metrics.totalPoints(), 0.001);
    }
}
