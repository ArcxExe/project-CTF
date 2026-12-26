import type { GradebookRowDto } from "@/shared/api/services/gradebook";

export interface GradebookRowDraftLike {
  labs: Record<number, string>;
  kt1: string;
  kt2: string;
  kt3: string;
  kt4: string;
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

  let labSum = 0;
  for (let i = 1; i <= 8; i++) {
    labSum += Math.max(0, parseGradebookNumber(draft.labs[i] ?? "0"));
  }
  const totalLab = round2(clamp(labSum, 0, DEFAULT_MAX_LAB_SCORE));
  const lPercent = round2(clamp((totalLab / DEFAULT_MAX_LAB_SCORE) * 100, 0, 100));

  const totalKt = round2(
    Math.max(0, parseGradebookNumber(draft.kt1)) +
      Math.max(0, parseGradebookNumber(draft.kt2)) +
      Math.max(0, parseGradebookNumber(draft.kt3)) +
      Math.max(0, parseGradebookNumber(draft.kt4)),
  );
  const rawMaxKt =
    (row.maxKt1 ?? 0) + (row.maxKt2 ?? 0) + (row.maxKt3 ?? 0) + (row.maxKt4 ?? 0);
  const maxKtTotal = rawMaxKt > 0 ? rawMaxKt : 100;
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
