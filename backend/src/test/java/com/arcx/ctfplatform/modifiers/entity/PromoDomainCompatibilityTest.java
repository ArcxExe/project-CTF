package com.arcx.ctfplatform.modifiers.entity;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class PromoDomainCompatibilityTest {

    @Test
    @DisplayName("PromoModifierType classifies legacy, target-selection, and penalty types for all 11 enum values")
    void promoModifierTypeClassifications() {
        assertThat(PromoModifierType.values()).hasSize(11);

        // Legacy types
        for (PromoModifierType legacy : List.of(
                PromoModifierType.FIXED_ADD,
                PromoModifierType.FIXED_SUB,
                PromoModifierType.DOUBLE_COEFF,
                PromoModifierType.TEMP_MULTIPLIER)) {
            assertThat(legacy.isLegacy()).as("%s.isLegacy()", legacy).isTrue();
            assertThat(legacy.requiresTargetSelection()).as("%s.requiresTargetSelection()", legacy).isFalse();
            assertThat(legacy.isPenalty()).as("%s.isPenalty()", legacy).isFalse();
        }

        // New non-legacy types
        assertThat(PromoModifierType.ADD_CTF.isLegacy()).isFalse();
        assertThat(PromoModifierType.ADD_CTF.requiresTargetSelection()).isFalse();
        assertThat(PromoModifierType.ADD_CTF.isPenalty()).isFalse();

        assertThat(PromoModifierType.SUB_CTF.isLegacy()).isFalse();
        assertThat(PromoModifierType.SUB_CTF.requiresTargetSelection()).isFalse();
        assertThat(PromoModifierType.SUB_CTF.isPenalty()).isTrue();

        assertThat(PromoModifierType.ADD_LAB.isLegacy()).isFalse();
        assertThat(PromoModifierType.ADD_LAB.requiresTargetSelection()).isTrue();
        assertThat(PromoModifierType.ADD_LAB.isPenalty()).isFalse();

        assertThat(PromoModifierType.SUB_LAB.isLegacy()).isFalse();
        assertThat(PromoModifierType.SUB_LAB.requiresTargetSelection()).isFalse();
        assertThat(PromoModifierType.SUB_LAB.isPenalty()).isTrue();

        assertThat(PromoModifierType.ADD_KT.isLegacy()).isFalse();
        assertThat(PromoModifierType.ADD_KT.requiresTargetSelection()).isTrue();
        assertThat(PromoModifierType.ADD_KT.isPenalty()).isFalse();

        assertThat(PromoModifierType.SUB_KT.isLegacy()).isFalse();
        assertThat(PromoModifierType.SUB_KT.requiresTargetSelection()).isFalse();
        assertThat(PromoModifierType.SUB_KT.isPenalty()).isTrue();

        assertThat(PromoModifierType.EXAM_GRADE.isLegacy()).isFalse();
        assertThat(PromoModifierType.EXAM_GRADE.requiresTargetSelection()).isFalse();
        assertThat(PromoModifierType.EXAM_GRADE.isPenalty()).isFalse();
    }

    @Test
    @DisplayName("PromoCode.resolveStatus prioritizes EXHAUSTED over EXPIRED and treats expiresAt == now as EXPIRED")
    void promoCodeResolveStatusPriority() {
        Instant now = Instant.parse("2026-12-25T12:00:00Z");

        PromoCode exhaustedAndExpired = PromoCode.builder()
                .code("EXH_EXP")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(10))
                .maxUses(2)
                .usedCount(2)
                .expiresAt(now.minusSeconds(60))
                .build();
        assertThat(exhaustedAndExpired.resolveStatus(now)).isEqualTo(PromoCodeStatus.EXHAUSTED);

        PromoCode expiredExact = PromoCode.builder()
                .code("EXP_EQ")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(10))
                .maxUses(5)
                .usedCount(1)
                .expiresAt(now)
                .build();
        assertThat(expiredExact.resolveStatus(now)).isEqualTo(PromoCodeStatus.EXPIRED);

        PromoCode expiredPast = PromoCode.builder()
                .code("EXP_PAST")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(10))
                .maxUses(5)
                .usedCount(1)
                .expiresAt(now.minusSeconds(1))
                .build();
        assertThat(expiredPast.resolveStatus(now)).isEqualTo(PromoCodeStatus.EXPIRED);

        PromoCode activeFuture = PromoCode.builder()
                .code("ACT_FUT")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(10))
                .maxUses(5)
                .usedCount(1)
                .expiresAt(now.plusSeconds(1))
                .build();
        assertThat(activeFuture.resolveStatus(now)).isEqualTo(PromoCodeStatus.ACTIVE);

        PromoCode activeNoExpiry = PromoCode.builder()
                .code("ACT_INF")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(10))
                .maxUses(5)
                .usedCount(0)
                .expiresAt(null)
                .build();
        assertThat(activeNoExpiry.resolveStatus(now)).isEqualTo(PromoCodeStatus.ACTIVE);
    }

    @Test
    @DisplayName("StudentScoreCalculator applies legacy promo types from BigDecimal and ignores all 7 new types")
    void studentScoreCalculatorAppliesLegacyAndIgnoresNewTypes() {
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).build();
        Competition comp = Competition.builder().id(compId).build();
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .taskId(UUID.randomUUID())
                .isCorrect(true)
                .scoreAwarded(100)
                .build();

        List<PromoCodeClaim> claims = List.of(
                claim(studentId, PromoModifierType.FIXED_ADD, BigDecimal.valueOf(25)),
                claim(studentId, PromoModifierType.DOUBLE_COEFF, BigDecimal.valueOf(2)),
                claim(studentId, PromoModifierType.FIXED_SUB, BigDecimal.valueOf(10)),
                claim(studentId, PromoModifierType.TEMP_MULTIPLIER, BigDecimal.valueOf(1)),
                // New types must be completely ignored
                claim(studentId, PromoModifierType.ADD_CTF, BigDecimal.valueOf(500)),
                claim(studentId, PromoModifierType.SUB_CTF, BigDecimal.valueOf(500)),
                claim(studentId, PromoModifierType.ADD_LAB, BigDecimal.valueOf(5)),
                claim(studentId, PromoModifierType.SUB_LAB, BigDecimal.valueOf(5)),
                claim(studentId, PromoModifierType.ADD_KT, BigDecimal.valueOf(5)),
                claim(studentId, PromoModifierType.SUB_KT, BigDecimal.valueOf(5)),
                claim(studentId, PromoModifierType.EXAM_GRADE, BigDecimal.valueOf(5))
        );

        // (100 + 25) * 2 * 1 - 10 = 240
        StudentScoreCalculator.CompetitionTaskScope taskScope = StudentScoreCalculator.buildTaskScope(
                comp,
                List.of(comp),
                List.of()
        );
        StudentScoreCalculator.CtfScoreResult result = StudentScoreCalculator.calculateCtfScore(
                student,
                List.of(attempt),
                List.of(),
                Map.of(),
                comp,
                taskScope,
                claims,
                List.of(),
                100.0
        );
        assertThat(result.ctfScore()).isEqualTo(240);

        StudentScoreCalculator.CtfScoreResult summedResult = StudentScoreCalculator.calculateSummedCtfScore(
                student,
                List.of(attempt),
                List.of(),
                Map.of(),
                List.of(comp),
                null,
                taskScope,
                claims,
                List.of(),
                100.0
        );
        assertThat(summedResult.ctfScore()).isEqualTo(240);
    }

    @Test
    @DisplayName("LabHistorySource.PROMO_CODE is a system source")
    void labHistorySourcePromoCodeIsSystemSource() {
        assertThat(LabHistorySource.PROMO_CODE.isSystemSource()).isTrue();
    }

    private PromoCodeClaim claim(UUID studentId, PromoModifierType type, BigDecimal value) {
        PromoCode promo = PromoCode.builder()
                .id(UUID.randomUUID())
                .code(type.name() + "_" + value)
                .modifierType(type)
                .value(value)
                .build();
        return PromoCodeClaim.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .promoCode(promo)
                .claimedAt(Instant.now())
                .build();
    }
}
