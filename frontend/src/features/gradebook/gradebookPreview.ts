import type { GradebookRowDto } from "@/shared/api/services/gradebook";

export interface GradebookRowDraftLike {
  labs: Record<number, string>;
  kt1: string;
  kt2: string;
  kt3: string;
  kt4: string;
  kts?: Record<number, string>;
  examScore: string;
}

export interface GradebookRowPreview {
  totalLab: number;
  lPercent: number;
  totalKt: number;
  kPercent: number;
  totalPoints: number;
  sScore: number;
  cumulativeGrade: number;
  finalGrade: number;
}

const DEFAULT_MAX_LAB_SCORE = 143;

export const parseGradebookNumber = (str: string): number => {
  if (!str || !str.trim()) return 0;
  const n = Number(str.trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const round2 = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export function computeGradebookRowPreview(
  row: GradebookRowDto,
  draft: GradebookRowDraftLike,
): GradebookRowPreview {
  if (row.status === "disqualified") {
    return {
      totalLab: row.totalLab,
      lPercent: row.lPercent,
      totalKt: row.totalKt,
      kPercent: row.kPercent,
      totalPoints: row.totalPoints,
      sScore: row.sScore,
      cumulativeGrade: row.cumulativeGrade ?? row.grade,
      finalGrade: row.grade,
    };
  }

  const labsCount = row.labsCount && row.labsCount > 0 ? row.labsCount : Math.max(8, Object.keys(row.labs ?? {}).length);
  const maxLabScore = row.maxLabScore && row.maxLabScore > 0 ? row.maxLabScore : DEFAULT_MAX_LAB_SCORE;

  let labSum = 0;
  for (let i = 1; i <= labsCount; i++) {
    labSum += Math.max(0, parseGradebookNumber(draft.labs[i] ?? "0"));
  }
  const totalLab = round2(clamp(labSum, 0, maxLabScore));
  const lPercent = round2(clamp((totalLab / maxLabScore) * 100, 0, 100));

  const ktCount = row.ktCount && row.ktCount > 0 ? row.ktCount : 4;
  let ktSum = 0;
  let maxKtSum = 0;
  if (draft.kts && Object.keys(draft.kts).length > 0) {
    for (let slot = 1; slot <= ktCount; slot++) {
      ktSum += Math.max(0, parseGradebookNumber(draft.kts[slot] ?? "0"));
      maxKtSum += row.maxKtScores?.[slot] ?? (slot === 1 ? row.maxKt1 : slot === 2 ? row.maxKt2 : slot === 3 ? row.maxKt3 : slot === 4 ? row.maxKt4 : 25) ?? 25;
    }
  } else {
    ktSum =
      Math.max(0, parseGradebookNumber(draft.kt1)) +
      Math.max(0, parseGradebookNumber(draft.kt2)) +
      Math.max(0, parseGradebookNumber(draft.kt3)) +
      Math.max(0, parseGradebookNumber(draft.kt4));
    maxKtSum =
      (row.maxKt1 ?? 0) + (row.maxKt2 ?? 0) + (row.maxKt3 ?? 0) + (row.maxKt4 ?? 0);
  }
  const totalKt = round2(ktSum);
  const maxKtTotal = row.maxTotalKt && row.maxTotalKt > 0 ? row.maxTotalKt : maxKtSum > 0 ? maxKtSum : 100;
  const kPercent = round2(clamp((totalKt / maxKtTotal) * 100, 0, 100));

  const totalPoints = round2(totalLab + totalKt);
  const cPercent = row.cPercent ?? 0;
  const sScore = round2(0.5 * lPercent + 0.25 * kPercent + 0.25 * cPercent);

  let cumulativeGrade = 2;
  if (row.isEligible) {
    if (sScore >= 85 && lPercent >= 60 && kPercent >= 60) {
      cumulativeGrade = 5;
    } else if (sScore >= 70) {
      cumulativeGrade = 4;
    } else if (sScore >= 50) {
      cumulativeGrade = 3;
    }
  }

  const trimmedExam = draft.examScore.trim();
  const parsedExam = trimmedExam ? Number(trimmedExam) : NaN;
  const finalGrade =
    Number.isInteger(parsedExam) && parsedExam >= 2 && parsedExam <= 5
      ? Math.max(cumulativeGrade, parsedExam)
      : cumulativeGrade;

  return {
    totalLab,
    lPercent,
    totalKt,
    kPercent,
    totalPoints,
    sScore,
    cumulativeGrade,
    finalGrade,
  };
}
