package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.repository.GradingScaleRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class GradingService {

    private static final double BOUNDARY_GAP_TOLERANCE = 1.0 + 1e-9;

    private GradingScaleRepository gradingScaleRepository;

    public GradingService() {
    }

    @Autowired
    public GradingService(@Autowired(required = false) GradingScaleRepository gradingScaleRepository) {
        this.gradingScaleRepository = gradingScaleRepository;
    }

    public void setGradingScaleRepository(GradingScaleRepository gradingScaleRepository) {
        this.gradingScaleRepository = gradingScaleRepository;
    }

    /**
     * Calculates the academic grade based on percentages (0.0 .. 100.0):
     * Uses dynamic rules from gradingScaleRepository (flow-specific -> global) when non-empty,
     * falling back to normative defaults:
     * - S < 50.00% -> 2
     * - 50.00% <= S < 70.00% -> 3
     * - 70.00% <= S < 85.00% -> 4
     * - S >= 85.00% -> 5 only if L >= 60.00% and K >= 60.00%, otherwise 4
     */
    public Integer calculateGrade(double s, double l, double k) {
        return calculateGrade(s, l, k, (UUID) null);
    }

    public Integer calculateGrade(double s, double l, double k, UUID flowId) {
        return calculateGrade(s, l, k, flowId, loadAllValidScales());
    }

    public record ScaleInterval(double minScore, double maxScore, int grade) {
    }

    public List<ScaleInterval> resolveScaleIntervals(UUID flowId, List<GradingScale> preloadedScales) {
        List<GradingScale> applicable = resolveApplicableScales(flowId, preloadedScales);
        if (applicable.isEmpty()) {
            return List.of();
        }
        double factor = isFractionalScale(applicable) ? 100.0 : 1.0;
        return applicable.stream()
                .sorted(Comparator
                        .comparingDouble((GradingScale sc) -> sc.getMinCoefficient().doubleValue())
                        .thenComparingDouble(sc -> sc.getMaxCoefficient().doubleValue()))
                .map(sc -> new ScaleInterval(
                        StudentScoreCalculator.roundToTwoDecimals(sc.getMinCoefficient().doubleValue() * factor),
                        StudentScoreCalculator.roundToTwoDecimals(sc.getMaxCoefficient().doubleValue() * factor),
                        sc.getGrade()
                ))
                .toList();
    }

    public Integer calculateGrade(double s, double l, double k, UUID flowId, List<GradingScale> preloadedScales) {
        List<GradingScale> applicable = resolveApplicableScales(flowId, preloadedScales);
        if (!applicable.isEmpty()) {
            double factor = isFractionalScale(applicable) ? 100.0 : 1.0;

            List<GradingScale> sortedAsc = applicable.stream()
                    .sorted(Comparator
                            .comparingDouble((GradingScale sc) -> sc.getMinCoefficient().doubleValue())
                            .thenComparingDouble(sc -> sc.getMaxCoefficient().doubleValue()))
                    .toList();

            int n = sortedAsc.size();
            for (int i = n - 1; i >= 0; i--) {
                GradingScale scale = sortedAsc.get(i);
                double min = scale.getMinCoefficient().doubleValue() * factor;
                double max = scale.getMaxCoefficient().doubleValue() * factor;
                boolean matches;
                if (i < n - 1) {
                    double nextMin = sortedAsc.get(i + 1).getMinCoefficient().doubleValue() * factor;
                    if (max <= nextMin && (nextMin - max) <= BOUNDARY_GAP_TOLERANCE) {
                        matches = s >= min && s < nextMin;
                    } else {
                        matches = s >= min && s <= max;
                    }
                } else {
                    matches = s >= min && s <= max;
                }

                if (matches) {
                    return applyHonorsThreshold(scale.getGrade(), l, k);
                }
            }

            // Never fall back to normative default thresholds when custom scales are configured:
            // if s falls in a gap between custom intervals (or above the highest max), assign the
            // highest custom interval whose min <= s; if s < lowestMin, assign 2.
            for (int i = n - 1; i >= 0; i--) {
                GradingScale scale = sortedAsc.get(i);
                double min = scale.getMinCoefficient().doubleValue() * factor;
                if (s >= min) {
                    return applyHonorsThreshold(scale.getGrade(), l, k);
                }
            }
            return 2;
        }

        return calculateDefaultGrade(s, l, k);
    }

    private boolean isFractionalScale(List<GradingScale> applicable) {
        return applicable.size() >= 2
                && applicable.stream().anyMatch(sc -> sc.getGrade() != null && sc.getGrade() >= 4)
                && applicable.stream().allMatch(sc -> sc.getMaxCoefficient().doubleValue() <= 1.0
                        && sc.getMinCoefficient().doubleValue() >= 0.0);
    }

    private int applyHonorsThreshold(int grade, double l, double k) {
        if (grade == 5 && (l < 60.0 || k < 60.0)) {
            return 4;
        }
        return grade;
    }

    public List<GradingScale> loadAllValidScales() {
        if (gradingScaleRepository == null) {
            return List.of();
        }
        List<GradingScale> all = gradingScaleRepository.findAll();
        if (all == null || all.isEmpty()) {
            return List.of();
        }
        return all.stream()
                .filter(sc -> sc != null
                        && sc.getMinCoefficient() != null
                        && sc.getMaxCoefficient() != null
                        && sc.getGrade() != null)
                .toList();
    }

    public Optional<List<GradingScale>> loadPreloadedScales() {
        return Optional.of(loadAllValidScales());
    }

    private List<GradingScale> resolveApplicableScales(UUID flowId, List<GradingScale> valid) {
        if (valid == null || valid.isEmpty()) {
            return List.of();
        }
        if (flowId != null) {
            List<GradingScale> flowScales = valid.stream()
                    .filter(sc -> flowId.equals(sc.getFlowId()))
                    .toList();
            if (!flowScales.isEmpty()) {
                return flowScales;
            }
        }
        return valid.stream()
                .filter(sc -> sc.getFlowId() == null)
                .toList();
    }

    private int calculateDefaultGrade(double s, double l, double k) {
        if (s < 50.0) {
            return 2;
        } else if (s < 70.0) {
            return 3;
        } else if (s < 85.0) {
            return 4;
        } else {
            if (l >= 60.0 && k >= 60.0) {
                return 5;
            } else {
                return 4;
            }
        }
    }

    public Integer calculateGrade(double s, double l, double k, boolean isEligible) {
        return calculateGrade(s, l, k, isEligible, null);
    }

    public Integer calculateGrade(double s, double l, double k, boolean isEligible, UUID flowId) {
        if (!isEligible) {
            return null;
        }
        return calculateGrade(s, l, k, flowId);
    }

    /**
     * Normalizes a direct exam grade to the 2..5 academic scale.
     * Exam is stored directly as an academic grade (2–5) rather than 0–100 points.
     */
    public Integer mapExamScoreToGrade(Integer examScore) {
        if (examScore == null) {
            return null;
        }
        return Math.max(2, Math.min(5, examScore));
    }

    public Integer calculateFinalGradeWithExam(double s, double l, double k, boolean isEligible, Integer examScore) {
        return calculateFinalGradeWithExam(s, l, k, isEligible, examScore, null);
    }

    public Integer calculateFinalGradeWithExam(
            double s,
            double l,
            double k,
            boolean isEligible,
            Integer examScore,
            UUID flowId
    ) {
        return calculateFinalGradeWithExam(s, l, k, isEligible, examScore, flowId, loadAllValidScales());
    }

    public Integer calculateFinalGradeWithExam(
            double s,
            double l,
            double k,
            boolean isEligible,
            Integer examScore,
            UUID flowId,
            List<GradingScale> preloadedScales
    ) {
        if (examScore != null) {
            int courseGrade = isEligible ? calculateGrade(s, l, k, flowId, preloadedScales) : 2;
            int examGrade = mapExamScoreToGrade(examScore);
            return Math.max(courseGrade, examGrade);
        }
        if (!isEligible) {
            return null;
        }
        return calculateGrade(s, l, k, flowId, preloadedScales);
    }

    public Integer getRecommendedGrade(double s, double l, double k) {
        return calculateGrade(s, l, k);
    }

    public Integer getRecommendedGrade(double s, double l, double k, boolean isEligible) {
        return calculateGrade(s, l, k, isEligible);
    }

    public Integer getRecommendedGrade(double sCoefficient) {
        return getRecommendedGrade(sCoefficient, null);
    }

    public Integer getRecommendedGrade(double sCoefficient, UUID flowId) {
        double sPercent = sCoefficient <= 1.0 ? sCoefficient * 100.0 : sCoefficient;
        return calculateGrade(sPercent, 100.0, 100.0, flowId);
    }
}
