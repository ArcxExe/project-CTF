import type {
  GradingScaleInterval,
  StudentDashboardGradeTarget,
  StudentDashboardResponse,
} from "@/shared/api/services/studentDashboard";

export interface WhatIfInput {
  labScore: number;
  ktScore: number;
  ctfScore: number;
  isEligible: boolean;
}

export interface WhatIfContext {
  labMax: number;
  ktMax: number;
  ctfNorm: number;
  examScore: number | null;
  gradingScale: GradingScaleInterval[];
}

export interface WhatIfResult {
  lPercent: number;
  kPercent: number;
  cPercent: number;
  sScore: number;
  cumulativeGrade: number | null;
  finalGrade: number | null;
  nextGrade: number | null;
  pointsToNextGrade: number | null;
  gradeTargets: StudentDashboardGradeTarget[];
  missingHonorsLabs: boolean;
  missingHonorsKt: boolean;
}

const DEFAULT_LAB_MAX = 143;
const DEFAULT_KT_MAX = 100;
const DEFAULT_CTF_NORM = 40;
const BOUNDARY_GAP_TOLERANCE = 1.0 + 1e-9;

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function sortedScales(scales: GradingScaleInterval[]): GradingScaleInterval[] {
  return [...scales].sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore);
}

function resolveThresholdForGrade(targetGrade: number, scales: GradingScaleInterval[]): number {
  if (scales.length > 0) {
    const matching = scales.filter((sc) => sc.grade >= targetGrade);
    if (matching.length > 0) {
      return round2(Math.min(...matching.map((sc) => sc.minScore)));
    }
  }
  switch (targetGrade) {
    case 3:
      return 50;
    case 4:
      return 70;
    case 5:
      return 85;
    default:
      return 100;
  }
}

function calculateRawGradeFromScale(sScore: number, scales: GradingScaleInterval[]): number {
  if (scales.length === 0) {
    if (sScore < 50) return 2;
    if (sScore < 70) return 3;
    if (sScore < 85) return 4;
    return 5;
  }

  const ordered = sortedScales(scales);
  const n = ordered.length;
  for (let i = n - 1; i >= 0; i--) {
    const scale = ordered[i];
    let matches: boolean;
    if (i < n - 1) {
      const nextMin = ordered[i + 1].minScore;
      if (scale.maxScore <= nextMin && nextMin - scale.maxScore <= BOUNDARY_GAP_TOLERANCE) {
        matches = sScore >= scale.minScore && sScore < nextMin;
      } else {
        matches = sScore >= scale.minScore && sScore <= scale.maxScore;
      }
    } else {
      matches = sScore >= scale.minScore && sScore <= scale.maxScore;
    }
    if (matches) {
      return scale.grade;
    }
  }

  for (let i = n - 1; i >= 0; i--) {
    if (sScore >= ordered[i].minScore) {
      return ordered[i].grade;
    }
  }
  return 2;
}

export function resolveWhatIfContext(data: StudentDashboardResponse): WhatIfContext {
  const labMax = Number.isFinite(data.labMax) && data.labMax > 0 ? data.labMax : DEFAULT_LAB_MAX;
  const rawKtMax = Number(data.ktMax ?? 0);
  const ktMax = Number.isFinite(rawKtMax) && rawKtMax > 0 ? rawKtMax : DEFAULT_KT_MAX;
  const rawCtfNorm = Number(data.ctfNorm ?? 0);
  const ctfNorm = Number.isFinite(rawCtfNorm) && rawCtfNorm > 0 ? rawCtfNorm : DEFAULT_CTF_NORM;
  const examScore =
    typeof data.examScore === "number" && Number.isFinite(data.examScore)
      ? Math.max(2, Math.min(5, Math.round(data.examScore)))
      : null;
  const gradingScale = Array.isArray(data.gradingScale) ? sortedScales(data.gradingScale) : [];

  return { labMax, ktMax, ctfNorm, examScore, gradingScale };
}

export function createInitialWhatIfInput(
  data: StudentDashboardResponse,
  context: WhatIfContext,
): WhatIfInput {
  const isEligible =
    typeof data.isEligible === "boolean"
      ? data.isEligible
      : data.currentGrade !== null &&
        data.labsSummary.completedCount >= Math.max(1, data.labsSummary.totalCount || 8);

  return {
    labScore: round2(clamp(Number(data.labScore ?? 0), 0, context.labMax)),
    ktScore: round2(clamp(Number(data.ktScore ?? 0), 0, context.ktMax)),
    ctfScore: round2(clamp(Number(data.ctfScore ?? 0), 0, context.ctfNorm)),
    isEligible,
  };
}

export function isWhatIfModified(input: WhatIfInput, initial: WhatIfInput): boolean {
  return (
    input.isEligible !== initial.isEligible ||
    Math.abs(input.labScore - initial.labScore) > 1e-6 ||
    Math.abs(input.ktScore - initial.ktScore) > 1e-6 ||
    Math.abs(input.ctfScore - initial.ctfScore) > 1e-6
  );
}

export function calculateWhatIf(input: WhatIfInput, context: WhatIfContext): WhatIfResult {
  const labScore = context.labMax > 0 ? clamp(input.labScore, 0, context.labMax) : 0;
  const ktScore = context.ktMax > 0 ? clamp(input.ktScore, 0, context.ktMax) : 0;
  const ctfScore = context.ctfNorm > 0 ? clamp(input.ctfScore, 0, context.ctfNorm) : 0;

  const lPercent =
    context.labMax > 0 ? round2(clamp((labScore / context.labMax) * 100, 0, 100)) : 0;
  const kPercent =
    context.ktMax > 0 ? round2(clamp((ktScore / context.ktMax) * 100, 0, 100)) : 0;
  const cPercent =
    context.ctfNorm > 0 ? round2(clamp((ctfScore / context.ctfNorm) * 100, 0, 100)) : 0;

  const sScore = round2(0.5 * lPercent + 0.25 * kPercent + 0.25 * cPercent);
  const rawGrade = calculateRawGradeFromScale(sScore, context.gradingScale);
  const honorsFailed = rawGrade === 5 && (lPercent < 60 || kPercent < 60);
  const missingHonorsLabs = honorsFailed && lPercent < 60;
  const missingHonorsKt = honorsFailed && kPercent < 60;
  const eligibleGrade = honorsFailed ? 4 : rawGrade;

  const cumulativeGrade = input.isEligible ? eligibleGrade : null;
  const finalGrade =
    context.examScore !== null
      ? Math.max(cumulativeGrade ?? 2, context.examScore)
      : cumulativeGrade;

  const effectiveForTarget = cumulativeGrade ?? 2;
  const nextGrade = effectiveForTarget >= 5 ? null : Math.max(3, effectiveForTarget + 1);
  const pointsToNextGrade =
    nextGrade === null
      ? 0
      : round2(Math.max(0, resolveThresholdForGrade(nextGrade, context.gradingScale) - sScore));

  const gradeTargets: StudentDashboardGradeTarget[] = [3, 4, 5].map((grade) => {
    const threshold = resolveThresholdForGrade(grade, context.gradingScale);
    return {
      grade,
      threshold,
      pointsRemaining: round2(Math.max(0, threshold - sScore)),
      achieved: cumulativeGrade !== null && cumulativeGrade >= grade,
    };
  });

  return {
    lPercent,
    kPercent,
    cPercent,
    sScore,
    cumulativeGrade,
    finalGrade,
    nextGrade,
    pointsToNextGrade,
    gradeTargets,
    missingHonorsLabs,
    missingHonorsKt,
  };
}
