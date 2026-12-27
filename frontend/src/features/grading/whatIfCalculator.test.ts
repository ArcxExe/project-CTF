import { describe, expect, it } from "vitest";
import type { StudentDashboardResponse } from "@/shared/api/services/studentDashboard";
import {
  calculateWhatIf,
  createInitialWhatIfInput,
  isWhatIfModified,
  resolveWhatIfContext,
} from "./whatIfCalculator";

const baseDashboard: StudentDashboardResponse = {
  fullName: "Иванов Иван",
  groupName: "ИУ5-61Б",
  bindingStatus: "ACTIVE",
  totalScore: 67.1,
  currentGrade: 3,
  nextGrade: 4,
  pointsToNextGrade: 2.9,
  labScore: 90,
  labMax: 143,
  ctfScore: 32,
  ktScore: 25,
  ktMax: 40,
  ctfNorm: 40,
  isEligible: true,
  lPercent: 62.94,
  kPercent: 62.5,
  cPercent: 80,
  examScore: null,
  gradingScale: [],
  activeCompetitions: [],
  upcomingCompetitions: [],
  availableTests: [],
  labsSummary: { completedCount: 8, totalCount: 8, pendingCount: 0 },
  recentMaterials: [],
};

describe("whatIfCalculator", () => {
  it("computes default 50/70/85 grade and component percentages", () => {
    const context = resolveWhatIfContext(baseDashboard);
    const input = createInitialWhatIfInput(baseDashboard, context);
    const result = calculateWhatIf(input, context);

    expect(result.lPercent).toBe(62.94);
    expect(result.kPercent).toBe(62.5);
    expect(result.cPercent).toBe(80);
    expect(result.sScore).toBe(67.1);
    expect(result.cumulativeGrade).toBe(3);
    expect(result.finalGrade).toBe(3);
    expect(result.nextGrade).toBe(4);
    expect(result.pointsToNextGrade).toBe(2.9);
    expect(result.missingHonorsLabs).toBe(false);
    expect(result.missingHonorsKt).toBe(false);
    expect(result.gradeTargets).toEqual([
      { grade: 3, threshold: 50, pointsRemaining: 0, achieved: true },
      { grade: 4, threshold: 70, pointsRemaining: 2.9, achieved: false },
      { grade: 5, threshold: 85, pointsRemaining: 17.9, achieved: false },
    ]);
  });

  it("caps grade at 4 and reports missing honors condition when K% < 60%", () => {
    const result = calculateWhatIf(
      { labScore: 143, ktScore: 50, ctfScore: 40, isEligible: true },
      { labMax: 143, ktMax: 100, ctfNorm: 40, examScore: null, gradingScale: [] },
    );

    expect(result.lPercent).toBe(100);
    expect(result.kPercent).toBe(50);
    expect(result.cPercent).toBe(100);
    expect(result.sScore).toBe(87.5);
    expect(result.cumulativeGrade).toBe(4);
    expect(result.finalGrade).toBe(4);
    expect(result.missingHonorsLabs).toBe(false);
    expect(result.missingHonorsKt).toBe(true);
    expect(result.nextGrade).toBe(5);
    expect(result.pointsToNextGrade).toBe(0);
  });

  it("caps grade at 4 and reports missing honors condition when L% < 60% on custom scale", () => {
    const result = calculateWhatIf(
      { labScore: 80, ktScore: 100, ctfScore: 40, isEligible: true },
      {
        labMax: 143,
        ktMax: 100,
        ctfNorm: 40,
        examScore: null,
        gradingScale: [
          { minScore: 40, maxScore: 59, grade: 3 },
          { minScore: 60, maxScore: 74, grade: 4 },
          { minScore: 75, maxScore: 100, grade: 5 },
        ],
      },
    );

    expect(result.lPercent).toBe(55.94);
    expect(result.sScore).toBe(77.97);
    expect(result.cumulativeGrade).toBe(4);
    expect(result.missingHonorsLabs).toBe(true);
    expect(result.missingHonorsKt).toBe(false);
  });

  it("returns null grades and no achieved targets when student is not eligible", () => {
    const result = calculateWhatIf(
      { labScore: 120, ktScore: 100, ctfScore: 40, isEligible: false },
      { labMax: 143, ktMax: 100, ctfNorm: 40, examScore: null, gradingScale: [] },
    );

    expect(result.cumulativeGrade).toBeNull();
    expect(result.finalGrade).toBeNull();
    expect(result.nextGrade).toBe(3);
    expect(result.gradeTargets.every((t) => !t.achieved)).toBe(true);
  });

  it("handles custom scale with boundary gap (<= 1.0) and wider gap fallback without reverting to default 50/70/85", () => {
    const scale = [
      { minScore: 50, maxScore: 69, grade: 3 },
      { minScore: 70, maxScore: 84, grade: 4 },
      { minScore: 86, maxScore: 100, grade: 5 },
    ];
    const context = { labMax: 100, ktMax: 100, ctfNorm: 100, examScore: null, gradingScale: scale };

    // S = 69.5 falls between max=69 and nextMin=70 (gap 1.0 <= 1.0 + 1e-9) -> grade 3
    expect(calculateWhatIf({ labScore: 69.5, ktScore: 69.5, ctfScore: 69.5, isEligible: true }, context).cumulativeGrade).toBe(3);
    // S = 85 falls in wider gap between 84 and 86 -> highest interval with min <= 85 (grade 4), NOT default 5
    expect(calculateWhatIf({ labScore: 85, ktScore: 85, ctfScore: 85, isEligible: true }, context).cumulativeGrade).toBe(4);
    // S = 40 below lowest min -> grade 2
    expect(calculateWhatIf({ labScore: 40, ktScore: 40, ctfScore: 40, isEligible: true }, context).cumulativeGrade).toBe(2);
  });

  it("clamps initial CTF score to ctfNorm without marking input modified", () => {
    const overNorm: StudentDashboardResponse = {
      ...baseDashboard,
      ctfScore: 60,
      ctfNorm: 40,
    };
    const context = resolveWhatIfContext(overNorm);
    const initial = createInitialWhatIfInput(overNorm, context);
    const result = calculateWhatIf(initial, context);

    expect(initial.ctfScore).toBe(40);
    expect(isWhatIfModified(initial, initial)).toBe(false);
    expect(result.cPercent).toBe(100);
  });

  it("guards against missing or zero ktMax without producing NaN or Infinity", () => {
    const missingCtx = resolveWhatIfContext({
      ...baseDashboard,
      ktMax: undefined,
      ctfNorm: undefined,
    });
    expect(missingCtx.ktMax).toBe(100);
    expect(missingCtx.ctfNorm).toBe(40);

    const zeroResult = calculateWhatIf(
      { labScore: 100, ktScore: 20, ctfScore: 10, isEligible: true },
      { labMax: 143, ktMax: 0, ctfNorm: 0, examScore: null, gradingScale: [] },
    );
    expect(Number.isFinite(zeroResult.kPercent)).toBe(true);
    expect(zeroResult.kPercent).toBe(0);
    expect(Number.isFinite(zeroResult.cPercent)).toBe(true);
    expect(zeroResult.cPercent).toBe(0);
  });

  it("applies existing examScore override as max(cumulative, exam) including when ineligible", () => {
    const context = { labMax: 143, ktMax: 100, ctfNorm: 40, examScore: 4, gradingScale: [] };

    const low = calculateWhatIf({ labScore: 10, ktScore: 10, ctfScore: 0, isEligible: true }, context);
    expect(low.cumulativeGrade).toBe(2);
    expect(low.finalGrade).toBe(4);

    const high = calculateWhatIf({ labScore: 143, ktScore: 100, ctfScore: 40, isEligible: true }, context);
    expect(high.cumulativeGrade).toBe(5);
    expect(high.finalGrade).toBe(5);

    const ineligible = calculateWhatIf({ labScore: 143, ktScore: 100, ctfScore: 40, isEligible: false }, context);
    expect(ineligible.cumulativeGrade).toBeNull();
    expect(ineligible.finalGrade).toBe(4);
    expect(ineligible.nextGrade).toBe(5);
    expect(ineligible.gradeTargets.map((t) => t.achieved)).toEqual([true, true, false]);
    expect(low.nextGrade).toBe(5);
    expect(low.gradeTargets.map((t) => t.achieved)).toEqual([true, true, false]);
  });
});
