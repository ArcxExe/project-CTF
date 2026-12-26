package com.arcx.ctfplatform.tests.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.entity.TestType;
import org.junit.jupiter.api.DisplayName;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class KtScoreCalculatorTest {

    @org.junit.jupiter.api.Test
    @DisplayName("Bonus score above question sum does not inflate kt max for peers")
    void bonusScoreDoesNotInflateKtMax() {
        UUID kt1Id = UUID.randomUUID();
        Test kt1 = Test.builder()
                .id(kt1Id)
                .title("КТ1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();

        Student alice = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("S-1")
                .status(StudentStatus.ACTIVE)
                .build();
        Student bob = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("S-2")
                .status(StudentStatus.ACTIVE)
                .build();

        QuizAttempt aliceAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(alice.getId())
                .score(27.0)
                .status(QuizAttemptStatus.COMPLETED)
                .build();
        QuizAttempt bobAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(bob.getId())
                .score(25.0)
                .status(QuizAttemptStatus.COMPLETED)
                .build();

        Map<UUID, Integer> qPoints = Map.of(kt1Id, 25);
        Map<UUID, Test> testMap = Map.of(kt1Id, kt1);

        KtScoreCalculator.KtMaxProfile profile = KtScoreCalculator.computeMaxProfile(
                List.of(alice, bob),
                List.of(kt1),
                List.of(aliceAttempt, bobAttempt),
                qPoints
        );

        assertThat(profile.kt1Max()).isEqualTo(25.0);
        assertThat(profile.totalKtMax()).isEqualTo(25.0);

        KtScoreCalculator.StudentKtResult bobResult = KtScoreCalculator.computeStudentKt(
                bob,
                List.of(bobAttempt),
                testMap,
                profile
        );
        assertThat(bobResult.kt1()).isEqualTo(25.0);
        assertThat(bobResult.kPercent()).isEqualTo(100.0);

        KtScoreCalculator.StudentKtResult aliceResult = KtScoreCalculator.computeStudentKt(
                alice,
                List.of(aliceAttempt),
                testMap,
                profile
        );
        assertThat(aliceResult.kt1()).isEqualTo(27.0);
        assertThat(aliceResult.kPercent()).isEqualTo(100.0);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("PENDING_REVIEW attempts are excluded from max profile, online slots, and student KT score")
    void pendingReviewAttemptsAreIgnored() {
        UUID kt1Id = UUID.randomUUID();
        Test kt1 = Test.builder()
                .id(kt1Id)
                .title("КТ1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();

        Student student = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("S-3")
                .status(StudentStatus.ACTIVE)
                .build();

        QuizAttempt pending = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(student.getId())
                .score(20.0)
                .status(QuizAttemptStatus.PENDING_REVIEW)
                .build();

        Map<UUID, Test> testMap = Map.of(kt1Id, kt1);

        KtScoreCalculator.KtMaxProfile profile = KtScoreCalculator.computeMaxProfile(
                List.of(student),
                List.of(kt1),
                List.of(pending),
                Map.of(kt1Id, 25)
        );
        assertThat(profile.kt1Max()).isEqualTo(25.0);

        double[] onlineSlots = KtScoreCalculator.computeOnlineSlotScores(List.of(pending), testMap);
        assertThat(onlineSlots[0]).isEqualTo(0.0);

        KtScoreCalculator.StudentKtResult result = KtScoreCalculator.computeStudentKt(
                student,
                List.of(pending),
                testMap,
                profile
        );
        assertThat(result.kt1()).isEqualTo(0.0);
        assertThat(result.totalKt()).isEqualTo(0.0);
        assertThat(result.kPercent()).isEqualTo(0.0);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Fractional COMPLETED scores are preserved accurately")
    void fractionalCompletedScorePreserved() {
        UUID kt1Id = UUID.randomUUID();
        Test kt1 = Test.builder()
                .id(kt1Id)
                .title("КТ1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();

        Student student = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("S-4")
                .status(StudentStatus.ACTIVE)
                .build();

        QuizAttempt completed = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(student.getId())
                .score(22.75)
                .status(QuizAttemptStatus.COMPLETED)
                .build();

        KtScoreCalculator.KtMaxProfile profile = KtScoreCalculator.computeMaxProfile(
                List.of(student),
                List.of(kt1),
                List.of(completed),
                Map.of(kt1Id, 25)
        );
        KtScoreCalculator.StudentKtResult result = KtScoreCalculator.computeStudentKt(
                student,
                List.of(completed),
                Map.of(kt1Id, kt1),
                profile
        );
        assertThat(result.kt1()).isEqualTo(22.75);
        assertThat(result.totalKt()).isEqualTo(22.75);
        assertThat(result.kPercent()).isEqualTo(91.0);
    }

    @org.junit.jupiter.api.Test
    @DisplayName("Latest COMPLETED attempt overwrites previous score even when lower")
    void latestCompletedAttemptWinsOverHigherEarlierAttempt() {
        UUID kt1Id = UUID.randomUUID();
        Test kt1 = Test.builder()
                .id(kt1Id)
                .title("КТ1")
                .type(TestType.CONTROL_POINT)
                .ktNumber(1)
                .status(TestStatus.PUBLISHED)
                .build();
        Student student = Student.builder()
                .id(UUID.randomUUID())
                .studentCode("S-retake")
                .status(StudentStatus.ACTIVE)
                .build();

        QuizAttempt attempt1 = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(student.getId())
                .attemptNumber(1)
                .score(80.0)
                .status(QuizAttemptStatus.COMPLETED)
                .completedAt(java.time.Instant.parse("2026-12-26T10:00:00Z"))
                .build();
        QuizAttempt attempt2 = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(kt1Id)
                .studentId(student.getId())
                .attemptNumber(2)
                .score(30.0)
                .status(QuizAttemptStatus.COMPLETED)
                .completedAt(java.time.Instant.parse("2026-12-26T11:00:00Z"))
                .build();

        KtScoreCalculator.KtMaxProfile profile = KtScoreCalculator.computeMaxProfile(
                List.of(student), List.of(kt1), List.of(attempt1, attempt2), Map.of(kt1Id, 100));
        KtScoreCalculator.StudentKtResult result = KtScoreCalculator.computeStudentKt(
                student, List.of(attempt1, attempt2), Map.of(kt1Id, kt1), profile);
        assertThat(result.kt1()).isEqualTo(30.0);
        assertThat(result.totalKt()).isEqualTo(30.0);

        double[] slots = KtScoreCalculator.computeOnlineSlotScores(
                List.of(attempt1, attempt2), Map.of(kt1Id, kt1));
        assertThat(slots[0]).isEqualTo(30.0);
    }
}
